import { assertNothingNewlyHidden, assertVisible, checkGridSize, checkSheetSize, mergedRanges, rowPastMerges, sheetLimits, type MergeRange, type SheetCell, type SheetEdit, type Worksheet } from '@difm/sheets';
import { AddWorksheetMergeCommand, applyNumberFormat, calculateWorkbook, captureWorkbook, exportCsv, exportXlsx, restoreWorkbook, shareStyles, withSheetEngine, type NativeWorksheet } from '@difm/sheets/node';
import { type EmbeddedPatch, type WorkbookContent } from '@difm/contracts';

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

function overwrite(tab: Worksheet, edits: SheetCell[], merges: MergeRange[] | undefined) {
  assertVisible(merges, edits);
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

type Place = { row: number; column: number; merges: MergeRange[] | undefined };

function matrixCells(matrix: Matrix, start: Place): SheetCell[] {
  return matrix.flatMap((line, r) => line.map((entry, c) => ({
    row: start.row + r, column: start.column + c,
    ...(entry !== null && typeof entry === 'object' ? { value: null, formula: entry.formula } : { value: entry }),
  })));
}

function writeMatrix(tab: Worksheet, matrix: Matrix, start: Place) {
  overwrite(tab, matrixCells(matrix, start), start.merges);
}

function appendMatrix(tab: Worksheet, matrix: Matrix, start: Place) {
  const rows = start.row + matrix.length;
  const columns = Math.max(tab.columns, ...matrix.map((line) => line.length));
  checkSheetSize({ rows, columns });
  // These rows start below the existing cells and merges, so no old cell can be replaced.
  for (const cell of matrixCells(matrix, start)) {
    if (cell.value !== null || cell.formula) tab.cells.push(cell);
  }
  tab.rows = rows;
  tab.columns = columns;
}

function applyGridEdits(content: WorkbookContent, edits: SheetEdit[]) {
  const grouped = new Map<string, SheetCell[]>();
  for (const { sheet, ...cell } of edits) {
    const cells = grouped.get(sheet) ?? [];
    cells.push(cell);
    grouped.set(sheet, cells);
  }
  const merges = mergedRanges(content.workbook.grid);
  for (const [sheet, cells] of grouped) {
    const tab = worksheet(content, sheet);
    overwrite(tab, cells, merges.get(tab.name));
  }
}

function applyCells(content: WorkbookContent, patch: Extract<SheetPatch, { op: 'sheet.edit' | 'sheet.set_range' | 'sheet.add_rows' }>) {
  if (patch.op === 'sheet.edit') {
    applyGridEdits(content, patch.edits);
    return;
  }
  const tab = worksheet(content, patch.sheet);
  const merges = mergedRanges(content.workbook.grid).get(tab.name);
  if (patch.op === 'sheet.add_rows') {
    // A merge can reach below the last filled row.
    const row = rowPastMerges(merges, tab.rows, { rows: patch.values.length, columns: Math.max(...patch.values.map((line) => line.length)) });
    appendMatrix(tab, patch.values, { row, column: 0, merges });
    return;
  }
  const { start, end } = bounds(patch.range);
  if (!patch.range.includes(':')) return writeMatrix(tab, patch.values, { ...start, merges });
  if (patch.values.length !== end.row - start.row + 1 || patch.values.some((row) => row.length !== end.column - start.column + 1)) {
    throw new Error('Supply one value per cell in the target range.');
  }
  writeMatrix(tab, patch.values, { ...start, merges });
}

function addChart(content: WorkbookContent, { op: _op, ...chart }: Extract<SheetPatch, { op: 'sheet.add_chart' }>) {
  const { start, end } = bounds(chart.range);
  if (end.column - start.column !== 1 || end.row - start.row >= 100 || content.charts.length >= 12) {
    throw new Error('Choose two chart columns with up to 100 rows. A workbook supports 12 charts.');
  }
  content.charts.push({ ...chart, sheet: worksheet(content, chart.sheet).name });
}

function addSheet({ workbook }: WorkbookContent, name: string, emptyWorksheet: (name: string) => Worksheet) {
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
  checkGridSize(content.workbook.grid!);
  return content;
}

type GridPatch = Extract<SheetPatch, { op: 'sheet.delete_rows' | 'sheet.delete_columns' | 'sheet.set_column_width' | 'sheet.merge_cells' | 'sheet.style' }>;

function editSpan(content: WorkbookContent, sheet: NativeWorksheet, patch: Extract<GridPatch, { start: number }>) {
  const { start, count } = patch;
  const rows = patch.op === 'sheet.delete_rows';
  const limit = rows ? sheet.getMaxRows() : sheet.getMaxColumns();
  if (start + count - 1 > limit) throw new Error('The range is outside the workbook.');
  if (patch.op === 'sheet.set_column_width') return sheet.setColumnWidths(start - 1, count, patch.pixels);
  if (count === limit) throw new Error('Keep at least one row and one column.');
  // Charts live outside the native grid, so the engine cannot shift their source references.
  const axis = rows ? 'row' : 'column';
  if (content.charts.some((chart) => chart.sheet === patch.sheet && bounds(chart.range).end[axis] >= start - 1)) {
    throw new Error('This deletion would move or remove chart data.');
  }
  if (rows) sheet.deleteRows(start - 1, count);
  else sheet.deleteColumns(start - 1, count);
  if ((rows ? sheet.getMaxRows() : sheet.getMaxColumns()) !== limit - count) throw new Error('The sheet could not apply this deletion.');
}

function setFont(range: ReturnType<NativeWorksheet['getRange']>, patch: Extract<GridPatch, { op: 'sheet.style' }>) {
  const { bold, italic, fontSize } = patch;
  if (bold === undefined && italic === undefined && fontSize === undefined) throw new Error('Choose at least one font setting.');
  if (bold !== undefined) range.setFontWeight(bold ? 'bold' : 'normal');
  if (italic !== undefined) range.setFontStyle(italic ? 'italic' : 'normal');
  if (fontSize !== undefined) range.setFontSize(fontSize);
}

function editRange(tab: Worksheet, sheet: NativeWorksheet, patch: Extract<GridPatch, { range: string }>) {
  const { start, end, size } = bounds(patch.range);
  if (size > sheetLimits.cells || end.row >= sheet.getMaxRows() || end.column >= sheet.getMaxColumns()) {
    throw new Error('The range is outside the workbook.');
  }
  const range = sheet.getRange(start.row, start.column, end.row - start.row + 1, end.column - start.column + 1);
  if (patch.op === 'sheet.style') { setFont(range, patch); return; }
  if (size < 2 || range.isPartOfMerge()) throw new Error('Choose two or more unmerged cells.');
  if (tab.cells.some(({ row, column }) => row >= start.row && row <= end.row && column >= start.column && column <= end.column
    && (row !== start.row || column !== start.column))) throw new Error('Only the top left cell may contain data.');
  return range;
}

async function editGrid(next: WorkbookContent, patch: GridPatch) {
  const tab = worksheet(next, patch.sheet);
  const grid = await withSheetEngine(async (_univer, api) => {
    const book = api.createWorkbook(restoreWorkbook(next.workbook, 'Workbook'));
    const sheet = book.getSheetByName(tab.name);
    if (!sheet) throw new Error('Choose an existing worksheet.');
    if ('start' in patch) editSpan(next, sheet, patch);
    else {
      const merge = editRange(tab, sheet, patch);
      if (merge) {
        // The range facade starts the asynchronous merge without returning its promise.
        const applied = await api.executeCommand(AddWorksheetMergeCommand.id, {
          unitId: book.getId(), subUnitId: sheet.getSheetId(), selections: [merge.getRange()], defaultMerge: true,
        });
        if (!applied || !merge.isMerged()) throw new Error('The sheet could not merge these cells.');
      }
    }
    return checkGridSize(JSON.stringify(shareStyles(book.save())));
  });
  captureNative(next, grid);
  if (patch.op === 'sheet.delete_rows' || patch.op === 'sheet.delete_columns') next.workbook = await calculateWorkbook(next.workbook);
  return next;
}

export function patchWorkbook(content: WorkbookContent, patch: SheetPatch, emptyWorksheet: (name: string) => Worksheet) {
  return patchOwnedWorkbook(structuredClone(content), patch, emptyWorksheet);
}

/** Changes `next` itself: content parsed for this edit alone needs no second copy of a large workbook. */
export async function patchOwnedWorkbook(next: WorkbookContent, patch: SheetPatch, emptyWorksheet: (name: string) => Worksheet) {
  switch (patch.op) {
    case 'sheet.capture': return captureNative(next, patch.grid);
    case 'sheet.format': return formatCells(next, patch);
    case 'sheet.edit':
    case 'sheet.set_range':
    case 'sheet.add_rows': applyCells(next, patch); break;
    case 'sheet.add_sheet': addSheet(next, patch.name, emptyWorksheet); break;
    case 'sheet.add_chart': addChart(next, patch); checkWorkbookSize(next); return next;
    case 'sheet.recalc': break;
    default: return editGrid(next, patch);
  }
  return recalculateWorkbook(next);
}

export async function recalculateWorkbook(next: WorkbookContent) {
  checkWorkbookSize(next);
  next.workbook = await calculateWorkbook(next.workbook);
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
  assertNothingNewlyHidden(previous, next.workbook);
  checkWorkbookSize(next);
  const oldTabs = new Set(previous.worksheets.map(({ name }) => name));
  const currentTabs = new Set(next.workbook.worksheets.map(({ name }) => name));
  next.charts = next.charts.filter(({ sheet }) => !sheet || !oldTabs.has(sheet) || currentTabs.has(sheet));
  return next;
}

export async function exportWorkbook(content: WorkbookContent, format: 'csv' | 'xlsx', name?: string, original?: Uint8Array) {
  if (format === 'csv') return { bytes: exportCsv(worksheet(content, name)), mime: 'text/csv' };
  return { bytes: await exportXlsx(content.workbook.worksheets, original, content.workbook.grid),
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
