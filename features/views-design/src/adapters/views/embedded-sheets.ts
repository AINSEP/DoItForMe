import { randomUUID } from 'node:crypto';
import { assertNothingNewlyHidden, assertVisible, checkGridSize, checkSheetSize, mergedRanges, sheetLimits, type Worksheet } from '@difm/sheets';
import { calculateWorkbook, captureWorkbook, exportCsv, exportXlsx, restoreWorkbook, shareStyles } from '@difm/sheets/node';
import { type EmbeddedPatch, type WorkbookContent } from '@difm/contracts';
import { bounds, patchWorkbook as patchJiniWorkbook, readRange as readJiniRange } from '@jini-ai/office/spreadsheets';

export { bounds };
type SheetPatch = Extract<EmbeddedPatch, { op: `sheet.${string}` }>;

function worksheet({ workbook }: WorkbookContent, name?: string) {
  const tab = name ? workbook.worksheets.find((sheet) => sheet.name === name) : workbook.worksheets[0];
  if (!tab) throw new Error('Choose an existing worksheet.');
  return tab;
}

export function readRange(content: WorkbookContent, name: string | undefined, range: string) {
  if (bounds(range).size > 1_000) throw new Error('Read at most 1,000 cells at a time.');
  return readJiniRange(content, name, range, { rows: sheetLimits.rows, columns: sheetLimits.columns });
}

function editorBounds(range: string) {
  const area = bounds(range);
  if (area.end.row >= sheetLimits.rows || area.end.column >= sheetLimits.columns) {
    throw new Error('The range is outside the workbook.');
  }
  return area;
}

function boundedFormat(content: WorkbookContent, patch: Extract<SheetPatch, { op: 'sheet.format' }>) {
  if (patch.freeze !== undefined) throw new Error('Freezing panes is unavailable because XLSX export cannot save them.');
  const tab = worksheet(content, patch.sheet);
  const columns = /^([a-z]+):([a-z]+)$/iu.exec(patch.range);
  const rows = /^([1-9][0-9]*):([1-9][0-9]*)$/u.exec(patch.range);
  // Only expand whole axes when we need to replace Jini's padding with the editor boundary.
  const width = Math.max(26, tab.columns + 6);
  const range = columns ? `${columns[1]}1:${columns[2]}${Math.min(sheetLimits.rows, Math.max(60, tab.rows + 20))}`
    : rows && width > sheetLimits.columns ? `A${rows[1]}:IV${rows[2]}` : patch.range;
  const shorthand = rows && range === patch.range;
  const area = editorBounds(shorthand ? `A${rows[1]}:A${rows[2]}` : range);
  if (area.size * (shorthand ? width : 1) > sheetLimits.cells) throw new Error('Format up to 200,000 cells per edit.');
  return { ...patch, range };
}

function checkDeletion(content: WorkbookContent, patch: Extract<SheetPatch, { op: 'sheet.delete_rows' | 'sheet.delete_columns' }>) {
  const tab = worksheet(content, patch.sheet);
  const [axis, range, dimension] = patch.op === 'sheet.delete_rows'
    ? ['row', patch.rows.replace(/\d+/gu, 'A$&'), 'rowCount'] as const
    : ['column', patch.columns.replace(/[A-Z]+/giu, '$&1'), 'columnCount'] as const;
  const { start, end } = editorBounds(range);
  const grid = restoreWorkbook(content.workbook, 'Workbook');
  const native = Object.values(grid.sheets ?? {}).find(({ name }) => name === tab.name);
  const limit = native?.[dimension];
  if (limit === undefined || end[axis] >= limit) throw new Error('The range is outside the workbook.');
  if (end[axis] - start[axis] + 1 === limit) throw new Error('Keep at least one row and one column.');
  // Charts live outside the native grid, so the engine cannot shift their source references.
  const firstSheet = content.workbook.worksheets[0]?.name;
  if (content.charts.some((chart) => (chart.sheet ?? firstSheet) === tab.name
    && bounds(chart.range).end[axis] >= start[axis])) {
    throw new Error('This deletion would move or remove chart data.');
  }
}

function checkAddition(content: WorkbookContent, patch: SheetPatch) {
  if (patch.op === 'sheet.add_sheet' && content.workbook.worksheets.length >= sheetLimits.sheets) {
    throw new Error('Choose a unique worksheet name. A workbook supports up to 20 tabs.');
  }
  if (patch.op !== 'sheet.add_chart') return;
  const { start, end } = editorBounds(patch.range);
  if (end.row - start.row >= 100 || content.charts.length >= 12) {
    throw new Error('Choose two chart columns with up to 100 rows. A workbook supports 12 charts.');
  }
}

function checkEmptyStringWrites(content: WorkbookContent, patch: SheetPatch) {
  if (!content.workbook.grid) return;
  if (patch.op === 'sheet.edit') {
    const emptyStrings = patch.edits.filter(({ value }) => value === '');
    if (!emptyStrings.length) return;
    const merges = mergedRanges(content.workbook.grid);
    for (const cell of emptyStrings) assertVisible(merges.get(cell.sheet), [cell]);
  }
  if (patch.op === 'sheet.set_range' && patch.values.some((line) => line.includes(''))) {
    const { start } = bounds(patch.range);
    const merges = mergedRanges(content.workbook.grid).get(worksheet(content, patch.sheet).name);
    patch.values.forEach((line, row) => line.forEach((value, column) => {
      if (value === '') assertVisible(merges, [{ row: start.row + row, column: start.column + column, value }]);
    }));
  }
}

function checkWorkbookSize(workbook: WorkbookContent['workbook']) {
  for (const tab of workbook.worksheets) checkSheetSize(tab);
  if (workbook.worksheets.reduce((sum, tab) => sum + tab.rows * tab.columns, 0) > sheetLimits.cells) {
    throw new Error('This workbook exceeds its total cell limit.');
  }
}

// Jini's patch appends below existing cells and merges, so an append replaces no old cell.

// Jini's append also starts past any merge that reaches below the last filled row.

// Merges are written into the grid data by Jini, so no asynchronous engine merge has to be awaited.

// Jini copies the content before every edit, so a large workbook briefly exists twice during an edit.

export async function patchWorkbook(content: WorkbookContent, patch: SheetPatch, calculate = calculateWorkbook) {
  if (patch.op === 'sheet.format') patch = boundedFormat(content, patch);
  if (patch.op === 'sheet.delete_rows' || patch.op === 'sheet.delete_columns') checkDeletion(content, patch);
  checkAddition(content, patch);
  checkEmptyStringWrites(content, patch);
  // Refuses a grid from the screen with too many tabs, over-long names or over-long cell text.
  if (patch.op === 'sheet.capture') captureWorkbook(patch.grid, content.workbook.format);
  const next = await patchJiniWorkbook(content, patch, (workbook) => {
    checkWorkbookSize(workbook);
    assertNothingNewlyHidden(content.workbook, workbook);
    return calculate(workbook);
  });
  assertNothingNewlyHidden(content.workbook, next.workbook);
  checkWorkbookSize(next.workbook);
  if (patch.op === 'sheet.add_sheet') {
    // Allocate the id while the new tab has no grid state or references.
    const grid = restoreWorkbook(content.workbook, 'Workbook');
    const id = randomUUID();
    grid.sheetOrder!.push(id);
    grid.sheets![id] = { id, name: patch.name };
    next.workbook.grid = JSON.stringify(grid);
  }
  const { grid } = next.workbook;
  if (grid && grid !== content.workbook.grid) {
    next.workbook.grid = checkGridSize(patch.op === 'sheet.format' ? boundedGrid(grid) : grid);
  }
  return next;
}

function boundedGrid(grid: string) {
  // Jini pads dimensions and repeats styles, which can exceed the editor's limits.
  const formatted = JSON.parse(grid) as ReturnType<typeof restoreWorkbook>;
  for (const tab of Object.values(formatted.sheets ?? {})) {
    if (tab.rowCount !== undefined) tab.rowCount = Math.min(tab.rowCount, sheetLimits.rows);
    if (tab.columnCount !== undefined) tab.columnCount = Math.min(tab.columnCount, sheetLimits.columns);
  }
  return JSON.stringify(shareStyles(formatted));
}

export async function exportWorkbook(content: WorkbookContent, format: 'csv' | 'xlsx', name?: string, original?: Uint8Array) {
  if (format === 'csv') return { bytes: exportCsv(worksheet(content, name) as Worksheet), mime: 'text/csv' };
  return { bytes: await exportXlsx(content.workbook.worksheets as Worksheet[], original, content.workbook.grid),
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
