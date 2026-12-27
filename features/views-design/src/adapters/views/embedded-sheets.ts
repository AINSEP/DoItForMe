import { assertNothingNewlyHidden, checkGridSize, checkSheetSize, sheetLimits, type Worksheet } from '@difm/sheets';
import { calculateWorkbook, captureWorkbook, exportCsv, exportXlsx, shareStyles } from '@difm/sheets/node';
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

// Jini's patching is bounded by the file format only, so the app's smaller editor limits stay here.
function checkFormatArea(content: WorkbookContent, patch: Extract<SheetPatch, { op: 'sheet.format' }>) {
  const tab = worksheet(content, patch.sheet);
  const columns = /^([a-z]+):([a-z]+)$/iu.exec(patch.range);
  const rows = /^([0-9]+):([0-9]+)$/u.exec(patch.range);
  const range = columns ? `${columns[1]}1:${columns[2]}${Math.min(sheetLimits.rows, Math.max(60, tab.rows + 20))}`
    : rows ? `A${rows[1]}:A${rows[2]}` : patch.range;
  const { end, size } = bounds(range);
  const width = rows ? Math.max(26, tab.columns + 6) : 1;
  if (end.row >= sheetLimits.rows || end.column >= sheetLimits.columns) throw new Error('The range is outside the workbook.');
  if (size * width > sheetLimits.cells) throw new Error('Format up to 200,000 cells per edit.');
}

function checkAddition(content: WorkbookContent, patch: SheetPatch) {
  if (patch.op === 'sheet.add_sheet' && content.workbook.worksheets.length >= sheetLimits.sheets) {
    throw new Error('Choose a unique worksheet name. A workbook supports up to 20 tabs.');
  }
  if (patch.op !== 'sheet.add_chart') return;
  const { start, end } = bounds(patch.range);
  if (end.row - start.row >= 100 || content.charts.length >= 12) {
    throw new Error('Choose two chart columns with up to 100 rows. A workbook supports 12 charts.');
  }
}

function checkWorkbookSize({ workbook }: WorkbookContent) {
  for (const tab of workbook.worksheets) checkSheetSize(tab);
  if (workbook.worksheets.reduce((sum, tab) => sum + tab.rows * tab.columns, 0) > sheetLimits.cells) {
    throw new Error('This workbook exceeds its total cell limit.');
  }
}

// Jini's patch appends below existing cells and merges, so an append replaces no old cell.

// Jini's append also starts past any merge that reaches below the last filled row.

// Charts live outside the native grid, so Jini's deletions shift or remove their source references itself.

// Merges are written into the grid data by Jini, so no asynchronous engine merge has to be awaited.

// Jini copies the content before every edit, so a large workbook briefly exists twice during an edit.

export async function patchWorkbook(content: WorkbookContent, patch: SheetPatch) {
  if (patch.op === 'sheet.format') checkFormatArea(content, patch);
  checkAddition(content, patch);
  // Refuses a grid from the screen with too many tabs, over-long names or over-long cell text.
  if (patch.op === 'sheet.capture') captureWorkbook(patch.grid, content.workbook.format);
  const next = await patchJiniWorkbook(content, patch, calculateWorkbook);
  if (patch.op === 'sheet.capture') assertNothingNewlyHidden(content.workbook, next.workbook);
  checkWorkbookSize(next);
  const { grid } = next.workbook;
  if (grid && grid !== content.workbook.grid) {
    // Jini writes a whole style on every formatted cell, which outgrows the stored grid on large ranges.
    if (patch.op === 'sheet.format') next.workbook.grid = JSON.stringify(shareStyles(JSON.parse(grid)));
    checkGridSize(next.workbook.grid!);
  }
  return next;
}

export async function exportWorkbook(content: WorkbookContent, format: 'csv' | 'xlsx', name?: string, original?: Uint8Array) {
  if (format === 'csv') return { bytes: exportCsv(worksheet(content, name) as Worksheet), mime: 'text/csv' };
  return { bytes: await exportXlsx(content.workbook.worksheets as Worksheet[], original, content.workbook.grid),
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
