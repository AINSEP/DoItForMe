import type { ICellData, IRange, IStyleData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import type { Style, Workbook, Worksheet as ExcelSheet } from 'exceljs';
import { sheetLimits } from '../limits.js';
import { assertVisible } from '../merge.js';
import type { SheetCell, Worksheet } from '../ports.js';
import { toGridStyle, withGridStyle, withoutGridStyle } from './cell-style.js';
import { shareStyles, stylesOmitted } from './shared-styles.js';
import { idFor, initialWorkbook } from './workbook.js';

// Set on a grid seeded from a file: its layout is then complete, so it replaces the file's on export.
const seeded = 'difmLayout';
// Each styled cell remembers where the file styled it, so borders and the like follow moved rows.
const origin = 'difmOrigin';
// Set on a grid seeded with the file's frozen panes, so one with none means the person unfroze them. Grids saved
// earlier never carried them, and must not unfreeze their file.
export const freezeSeeded = 'difmFreeze';

const columnPixels = (width: number) => Math.round(width * 7 + 5);
const columnWidth = (pixels: number) => (pixels - 5) / 7;
const rowPixels = (points: number) => Math.round(points * 4 / 3);
const rowPoints = (pixels: number) => pixels * 3 / 4;

function position(address: string) {
  const [, letters, digits] = /^([A-Z]+)([0-9]+)$/u.exec(address)!;
  const column = [...letters!].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  return { row: Number(digits) - 1, column };
}

function mergeRanges(sheet: ExcelSheet): IRange[] {
  return (sheet.model.merges ?? []).map((range) => {
    const [first, last] = range.split(':');
    const start = position(first!);
    const end = position(last ?? first!);
    return { startRow: start.row, endRow: end.row, startColumn: start.column, endColumn: end.column };
  });
}

function styledCells(sheet: ExcelSheet) {
  const cells: { row: number; column: number; style: Partial<Style> }[] = [];
  sheet.eachRow({ includeEmpty: true }, (line, row) => line.eachCell({ includeEmpty: true }, (cell, column) => {
    if (Object.keys(cell.style ?? {}).length) cells.push({ row: row - 1, column: column - 1, style: cell.style });
  }));
  return cells;
}

function seedCells(tab: Partial<IWorksheetData>, sheet: ExcelSheet) {
  const data = (tab.cellData ??= {});
  for (const { row, column, style } of styledCells(sheet)) {
    const line = (data[row] ??= {});
    line[column] = { ...line[column], s: toGridStyle(style), custom: { [origin]: [row, column] } };
  }
}

function seedSizes(tab: Partial<IWorksheetData>, sheet: ExcelSheet) {
  const columns: Record<number, { w?: number; hd?: 0 | 1 }> = {};
  const rows: Record<number, { h?: number; hd?: 0 | 1 }> = {};
  for (let index = 1; index <= Math.min(sheet.columnCount, sheetLimits.columns); index++) {
    const { width, hidden } = sheet.getColumn(index);
    if (width || hidden) columns[index - 1] = { ...(width ? { w: columnPixels(width) } : {}), ...(hidden ? { hd: 1 } : {}) };
  }
  sheet.eachRow({ includeEmpty: true }, (line, index) => {
    if (line.height || line.hidden) rows[index - 1] = { ...(line.height ? { h: rowPixels(line.height) } : {}), ...(line.hidden ? { hd: 1 } : {}) };
  });
  tab.columnData = columns;
  tab.rowData = rows;
}

const frozenCell = (rows: number, columns: number) => ({ startRow: rows || -1, startColumn: columns || -1 });

function seedFreeze(tab: Partial<IWorksheetData>, sheet: ExcelSheet) {
  const view = sheet.views?.[0];
  if (view?.state !== 'frozen') return;
  const rows = view.ySplit ?? 0;
  const columns = view.xSplit ?? 0;
  // A split outside the grid would leave nothing to scroll.
  if (rows >= tab.rowCount! || columns >= tab.columnCount!) return;
  tab.freeze = { ySplit: rows, xSplit: columns, ...frozenCell(rows, columns) };
}

function panes(sheet: ExcelSheet, rows: number, columns: number) {
  if (!rows && !columns) return { state: 'normal' as const };
  return { state: 'frozen' as const, xSplit: columns, ySplit: rows, topLeftCell: sheet.getCell(rows + 1, columns + 1).address };
}

/** Zoom, grid lines and the like stay as the file had them; only the panes change. */
function withoutPanes(view: object) {
  const paneKeys = new Set(['state', 'xSplit', 'ySplit', 'topLeftCell', 'activeCell']);
  return Object.fromEntries(Object.entries(view).filter(([key]) => !paneKeys.has(key)));
}

const isFrozen = (view?: { state?: string }) => view?.state === 'frozen';

function applyFreeze(sheet: ExcelSheet, { freeze }: Partial<IWorksheetData>, seededFreeze: boolean) {
  const { ySplit: rows = 0, xSplit: columns = 0 } = freeze ?? {};
  const [view, ...others] = sheet.views ?? [];
  // With no panes on the grid, only a file that is frozen and was seeded that way has something to undo.
  if (!rows && !columns && !(seededFreeze && isFrozen(view))) return;
  sheet.views = [{ ...withoutPanes(view ?? {}), ...panes(sheet, rows, columns) }, ...others];
}

/** The editable grid for an imported workbook, carrying the file's formatting so edits move it. */
export function seedGrid(workbook: Workbook, worksheets: Worksheet[]): string | undefined {
  const styled = gridText(workbook, worksheets, true);
  if (styled.length <= sheetLimits.gridChars) return styled;
  // Too big to carry every style: keep the merges, which edits must respect. Export then keeps the file's styles.
  const plain = gridText(workbook, worksheets, false);
  return plain.length <= sheetLimits.gridChars ? plain : undefined;
}

function gridText(workbook: Workbook, worksheets: Worksheet[], styled: boolean) {
  const grid = initialWorkbook({ name: 'Workbook', worksheets });
  for (const [index, { name }] of worksheets.entries()) {
    const sheet = workbook.getWorksheet(name);
    const tab = grid.sheets?.[idFor({ index })];
    if (!sheet || !tab) continue;
    if (styled) seedCells(tab, sheet);
    seedSizes(tab, sheet);
    seedFreeze(tab, sheet);
    tab.mergeData = mergeRanges(sheet);
  }
  return JSON.stringify(shareStyles({ ...grid, custom: { [styled ? seeded : stylesOmitted]: true, [freezeSeeded]: true } }));
}

export function readLayout(grid?: string) {
  const data = grid ? JSON.parse(grid) as Partial<IWorkbookData> : {};
  const tabs = new Map(Object.values(data.sheets ?? {}).map((tab) => [tab.name, tab]));
  return { tabs, styles: data.styles ?? {}, complete: data.custom?.[seeded] === true, frozen: data.custom?.[freezeSeeded] === true };
}

export type Layout = ReturnType<typeof readLayout>;

/** Lift the file's own formatting off the sheet, returning its cell styles by where they were. */
export function liftLayout(sheet: ExcelSheet, { complete }: Layout) {
  const origins = new Map<string, Partial<Style>>();
  if (!complete) return origins;
  for (const range of [...sheet.model.merges ?? []]) sheet.unMergeCells(range);
  for (const { row, column, style } of styledCells(sheet)) {
    origins.set(`${row},${column}`, style);
    sheet.getCell(row + 1, column + 1).style = {};
  }
  for (let index = 1; index <= sheet.columnCount; index++) Object.assign(sheet.getColumn(index), { width: undefined, hidden: false });
  sheet.eachRow({ includeEmpty: true }, (line) => { Object.assign(line, { height: undefined, hidden: false }); });
  return origins;
}

function applyMerges(sheet: ExcelSheet, ranges: IRange[], cells: SheetCell[]) {
  const existing = mergeRanges(sheet);
  const overlaps = (a: IRange, b: IRange) => a.startRow <= b.endRow && b.startRow <= a.endRow
    && a.startColumn <= b.endColumn && b.startColumn <= a.endColumn;
  assertVisible(ranges, cells);
  for (const range of ranges) {
    if (existing.some((other) => overlaps(range, other))) continue;
    sheet.mergeCells(range.startRow + 1, range.startColumn + 1, range.endRow + 1, range.endColumn + 1);
  }
}

type Source = { origins: Map<string, Partial<Style>>; styles: Layout['styles']; complete: boolean };

function applyCell(sheet: ExcelSheet, [row, column]: [number, number], cell: ICellData, { origins, styles, complete }: Source) {
  const style: IStyleData | undefined = (typeof cell.s === 'string' ? styles[cell.s] : cell.s) ?? undefined;
  const from = cell.custom?.[origin] as [number, number] | undefined;
  if (!style && !from) return;
  const target = sheet.getCell(row + 1, column + 1);
  const file = from && origins.get(from.join(','));
  const base = complete ? withoutGridStyle(file || {}) : target.style;
  target.style = withGridStyle(base, style ?? {});
}

type Size = { hd?: number } | null | undefined;

function applySize<T extends { hidden?: boolean }>(target: T, size: Size, resize: (target: T) => void) {
  if (size?.hd) target.hidden = true;
  if (size) resize(target);
}

function applySizes(sheet: ExcelSheet, { columnData, rowData }: Partial<IWorksheetData>) {
  for (const [index, size] of Object.entries(columnData ?? {})) {
    applySize(sheet.getColumn(Number(index) + 1), size, (column) => { if (size?.w) column.width = columnWidth(size.w); });
  }
  for (const [index, size] of Object.entries(rowData ?? {})) {
    applySize(sheet.getRow(Number(index) + 1), size, (row) => { if (size?.h) row.height = rowPoints(size.h); });
  }
}

/** Write the grid's merges, sizes and cell styles. Values must already be on the sheet. */
export function applyLayout(sheet: ExcelSheet, cells: SheetCell[], layout: Layout, origins: Source['origins']) {
  const tab = layout.tabs.get(sheet.name);
  if (!tab) return;
  applyMerges(sheet, tab.mergeData ?? [], cells);
  applySizes(sheet, tab);
  applyFreeze(sheet, tab, layout.frozen);
  const source = { origins, styles: layout.styles, complete: layout.complete };
  for (const [row, line] of Object.entries(tab.cellData ?? {})) {
    for (const [column, cell] of Object.entries(line as Record<string, ICellData | null>)) {
      if (cell) applyCell(sheet, [Number(row), Number(column)], cell, source);
    }
  }
}
