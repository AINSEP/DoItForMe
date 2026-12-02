import { checkSheetSize, sheetLimits, type SheetCell, type SheetEdit, type Worksheet } from '@difm/sheets';
import { applyNumberFormat, calculateWorkbook, captureWorkbook, exportCsv, exportXlsx, numberFormats } from '@difm/sheets/node';
import type { EmbeddedPatch, WorkbookContent } from '../../contracts/embedded-editors.ts';

export const emptyWorksheet = (name = 'Sheet1'): Worksheet => ({ name, rows: 0, columns: 0, cells: [] });
type SheetPatch = Extract<EmbeddedPatch, { op: `sheet.${string}` }>;
type Matrix = Extract<SheetPatch, { op: 'sheet.set_range' }>['values'];

function coordinates(cell: string) {
  const [, column, row] = /^([A-Z]+)([0-9]+)$/u.exec(cell.replaceAll('$', '').toUpperCase())!;
  const index = [...column!].reduce((acc, letter) => acc * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  const result = { column: index, row: Number(row) - 1 };
  if (result.row >= sheetLimits.rows || index >= sheetLimits.columns || !row) throw new Error('The range is outside the workbook.');
  return result;
}

export function bounds(range: string) {
  const [first, last] = range.split(':');
  const start = coordinates(first!);
  const end = coordinates(last ?? first!);
  if (end.row < start.row || end.column < start.column) throw new Error('Enter the range from top left to bottom right.');
  return { start, end, size: (end.row - start.row + 1) * (end.column - start.column + 1) };
}

function worksheet({ workbook }: WorkbookContent, name?: string) {
  const tab = name ? workbook.worksheets.find((sheet) => sheet.name === name) : workbook.worksheets[0];
  if (!tab) throw new Error('Choose an existing worksheet.');
  return tab;
}

const cellKey = ({ row, column }: Pick<SheetCell, 'row' | 'column'>) => row * sheetLimits.columns + column;

export function readRange(content: WorkbookContent, name: string | undefined, range: string) {
  const tab = worksheet(content, name);
  const { start, end, size } = bounds(range);
  if (size > 1_000) throw new Error('Read at most 1,000 cells at a time.');
  const cells = new Map(tab.cells.map((cell) => [cellKey(cell), cell]));
  const values = Array.from({ length: end.row - start.row + 1 }, (_, row) =>
    Array.from({ length: end.column - start.column + 1 }, (_, column) => {
      const cell = cells.get(cellKey({ row: row + start.row, column: column + start.column }));
      if (cell?.formula) return { formula: cell.formula, value: cell.value };
      return cell?.value ?? null;
    }));
  return { sheet: tab.name, range, values };
}

function overwrite(tab: Worksheet, edits: SheetCell[]) {
  const cells = new Map(tab.cells.map((cell) => [cellKey(cell), cell]));
  for (const cell of edits) {
    if (cell.row >= sheetLimits.rows || cell.column >= sheetLimits.columns) throw new Error('The edit exceeds the workbook bounds.');
    if (cell.value === null && !cell.formula) cells.delete(cellKey(cell));
    else cells.set(cellKey(cell), cell);
    tab.rows = Math.max(tab.rows, cell.row + 1);
    tab.columns = Math.max(tab.columns, cell.column + 1);
  }
  checkSheetSize(tab);
  tab.cells = [...cells.values()];
}

function writeMatrix(tab: Worksheet, matrix: Matrix, start: { row: number; column: number }) {
  overwrite(tab, matrix.flatMap((line, r) => line.map((entry, c) => ({
    row: start.row + r, column: start.column + c,
    ...(entry !== null && typeof entry === 'object' ? { value: null, formula: entry.formula } : { value: entry }),
  }))));
}

function applyGridEdits(content: WorkbookContent, edits: SheetEdit[]) {
  const grouped = new Map<string, SheetCell[]>();
  for (const { sheet, ...cell } of edits) {
    const cells = grouped.get(sheet) ?? [];
    cells.push(cell);
    grouped.set(sheet, cells);
  }
  for (const [sheet, cells] of grouped) overwrite(worksheet(content, sheet), cells);
}

function applyCells(content: WorkbookContent, patch: Extract<SheetPatch, { op: 'sheet.edit' | 'sheet.set_range' | 'sheet.add_rows' }>) {
  if (patch.op === 'sheet.edit') {
    applyGridEdits(content, patch.edits);
    return;
  }
  const tab = worksheet(content, patch.sheet);
  if (patch.op === 'sheet.add_rows') {
    writeMatrix(tab, patch.values, { row: tab.rows, column: 0 });
    return;
  }
  const { start, end } = bounds(patch.range);
  if (!patch.range.includes(':')) return writeMatrix(tab, patch.values, start);
  if (patch.values.length !== end.row - start.row + 1 || patch.values.some((row) => row.length !== end.column - start.column + 1)) {
    throw new Error('Supply one value per cell in the target range.');
  }
  writeMatrix(tab, patch.values, start);
}

function addChart(content: WorkbookContent, { op: _op, ...chart }: Extract<SheetPatch, { op: 'sheet.add_chart' }>) {
  const { start, end } = bounds(chart.range);
  if (end.column - start.column !== 1 || end.row - start.row >= 100 || content.charts.length >= 12) {
    throw new Error('Choose two chart columns with up to 100 rows. A workbook supports 12 charts.');
  }
  content.charts.push({ ...chart, sheet: worksheet(content, chart.sheet).name });
}

function addSheet({ workbook }: WorkbookContent, name: string) {
  if (workbook.worksheets.length >= sheetLimits.sheets || workbook.worksheets.some((sheet) => sheet.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('Choose a unique worksheet name. A workbook supports up to 20 tabs.');
  }
  workbook.worksheets.push(emptyWorksheet(name));
}

const formats = { currency: '$#,##0.00', number: '#,##0.00', percent: '0.00%', date: 'yyyy-mm-dd', general: 'General' } as const;
const currencies = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', CAD: 'CA$', AUD: 'A$' } as const;

function formatCells(content: WorkbookContent, patch: Extract<SheetPatch, { op: 'sheet.format' }>) {
  const tab = worksheet(content, patch.sheet);
  const columns = /^([a-z]+):([a-z]+)$/iu.exec(patch.range);
  const range = columns ? `${columns[1]}1:${columns[2]}${Math.min(sheetLimits.rows, Math.max(60, tab.rows + 20))}` : patch.range;
  const area = bounds(range);
  if (area.size > sheetLimits.cells) throw new Error('Format up to 200,000 cells per edit.');
  const symbol = currencies[patch.currency ?? 'USD'];
  const pattern = patch.format === 'currency' ? `"${symbol}"#,##0${patch.currency === 'JPY' ? '' : '.00'}` : formats[patch.format];
  content.workbook = applyNumberFormat(content.workbook, tab.name, area, pattern);
  return content;
}

export async function patchWorkbook(content: WorkbookContent, patch: SheetPatch) {
  const next = structuredClone(content);
  if (patch.op === 'sheet.capture') return captureNative(next, patch.grid);
  if (patch.op === 'sheet.format') return formatCells(next, patch);
  switch (patch.op) {
    case 'sheet.edit':
    case 'sheet.set_range':
    case 'sheet.add_rows': applyCells(next, patch); break;
    case 'sheet.add_sheet': addSheet(next, patch.name); break;
    case 'sheet.add_chart': addChart(next, patch); break;
    case 'sheet.recalc': break;
  }
  checkWorkbookSize(next);
  if (patch.op !== 'sheet.add_chart') next.workbook = await calculateWorkbook(next.workbook);
  return next;
}

function checkWorkbookSize(next: WorkbookContent) {
  if (next.workbook.worksheets.reduce((sum, tab) => sum + tab.rows * tab.columns, 0) > sheetLimits.cells) {
    throw new Error('This workbook exceeds its total cell limit.');
  }
}

function captureNative(next: WorkbookContent, grid: string) {
  const previous = next.workbook;
  next.workbook = captureWorkbook(grid, previous.format);
  checkWorkbookSize(next);
  const oldTabs = new Set(previous.worksheets.map(({ name }) => name));
  const currentTabs = new Set(next.workbook.worksheets.map(({ name }) => name));
  next.charts = next.charts.filter(({ sheet }) => !sheet || !oldTabs.has(sheet) || currentTabs.has(sheet));
  return next;
}

export async function exportWorkbook(content: WorkbookContent, format: 'csv' | 'xlsx', name?: string, original?: Uint8Array) {
  if (format === 'csv') return { bytes: exportCsv(worksheet(content, name)), mime: 'text/csv' };
  return { bytes: await exportXlsx(content.workbook.worksheets, original, numberFormats(content.workbook)),
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
