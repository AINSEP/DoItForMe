import { randomUUID } from 'node:crypto';
import { assertNothingNewlyHidden, assertVisible, checkGridSize, checkSheetSize, mergedRanges, sheetLimits, type Worksheet } from '@difm/sheets';
import { calculateWorkbook } from '@jini-ai/office/spreadsheets/univer-calc';
import { captureWorkbook, exportCsv, exportXlsx, restoreWorkbook, shareStyles } from '@difm/sheets/node';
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

type Grid = ReturnType<typeof restoreWorkbook>;

function savedGrid(content: WorkbookContent): Grid {
  return content.workbook.grid ? JSON.parse(content.workbook.grid) as Grid : {};
}

function nativeTab(grid: Grid, name: string) {
  return Object.values(grid.sheets ?? {}).find((tab) => tab.name === name);
}

// Jini evaluates the native worksheet and range rules. Keep the guard for permission points.
const protectionPoints = 'SHEET_WORKSHEET_PROTECTION_POINT_PLUGIN';

function hasProtectionRules(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === 'object') return Object.values(value).some(hasProtectionRules);
  return value != null;
}

function checkProtectionPoints(content: WorkbookContent, patch: SheetPatch) {
  if (patch.op === 'sheet.capture' || patch.op === 'sheet.add_chart' || patch.op === 'sheet.add_sheet' || patch.op === 'sheet.recalc') return;
  const grid = content.workbook.grid;
  if (!grid || (!grid.includes('"resources"') && !grid.includes('\\u'))) return;
  if (savedGrid(content).resources?.some(({ name, data }) => name === protectionPoints
    && (typeof data !== 'string' || (data.trim() !== '' && hasProtectionRules(JSON.parse(data)))))) {
    throw new Error('Spreadsheet commands cannot edit a workbook with protected sheets or ranges.');
  }
}

type FormatPatch = Extract<SheetPatch, { op: 'sheet.format' }>;
type DeletionPatch = Extract<SheetPatch, { op: 'sheet.delete_rows' | 'sheet.delete_columns' }>;

function unfreezes({ freeze }: FormatPatch) {
  return freeze?.rows === 0 && freeze.columns === 0;
}

function removesLayout({ merge, hideRows, hideColumns }: FormatPatch) {
  return [merge, hideRows, hideColumns].includes(false);
}

export function needsOriginalLayout(patch: SheetPatch) {
  return patch.op === 'sheet.manage_sheet' ? patch.action !== 'delete' : patch.op === 'sheet.format' && (removesLayout(patch) || unfreezes(patch));
}

function checkTabManagement(content: WorkbookContent, patch: Extract<SheetPatch, { op: 'sheet.manage_sheet' }>, imported: readonly string[]) {
  if (patch.action === 'delete') return;
  if (imported.includes(worksheet(content, patch.sheet).name)) {
    throw new Error('Renaming or moving an imported worksheet is unavailable because XLSX export cannot preserve it.');
  }
}

// A grid saved before frozen panes were carried cannot tell export to remove the file's own.
function checkUnfreeze(content: WorkbookContent, patch: FormatPatch, imported: readonly string[]) {
  if (!unfreezes(patch) || !imported.includes(worksheet(content, patch.sheet).name)) return;
  if (savedGrid(content).custom?.['difmFreeze'] !== true) {
    throw new Error('Unfreezing is unavailable for this older import. Import the file again, then unfreeze it.');
  }
}

function checkFormat(content: WorkbookContent, patch: FormatPatch, imported: readonly string[]) {
  if (patch.style && Object.values(patch.style).every((value) => value === undefined)) throw new Error('Choose at least one font setting.');
  if (removesLayout(patch) && imported.includes(worksheet(content, patch.sheet).name)
    && savedGrid(content).custom?.['difmLayout'] !== true) {
    throw new Error('Unmerging or unhiding is unavailable because XLSX export cannot save those changes with an incomplete imported layout.');
  }
  checkUnfreeze(content, patch, imported);
}

function formatArea(range: string, tab: Worksheet, height: number) {
  const columns = /^([a-z]+):([a-z]+)$/iu.exec(range);
  const rows = /^([1-9][0-9]*):([1-9][0-9]*)$/u.exec(range);
  const width = Math.max(26, tab.columns + 6);
  if (columns) range = `${columns[1]}1:${columns[2]}${height}`;
  // Replace Jini's whole-row padding when the range reaches the editor boundary.
  if (rows && width > sheetLimits.columns) range = `A${rows[1]}:IV${rows[2]}`;
  const shorthand = rows && width <= sheetLimits.columns;
  const area = editorBounds(shorthand ? `A${rows[1]}:A${rows[2]}` : range);
  return { range, row: area.end.row, column: shorthand ? width - 1 : area.end.column, size: area.size * (shorthand ? width : 1) };
}

function boundedFormat(content: WorkbookContent, patch: FormatPatch, imported: readonly string[]) {
  checkFormat(content, patch, imported);
  const tab = worksheet(content, patch.sheet);
  const { style, merge, columnWidth, rowHeight, hideRows, hideColumns } = patch;
  const layout = [style, merge, columnWidth, rowHeight, hideRows, hideColumns].some((value) => value !== undefined);
  const native = layout ? nativeTab(restoreWorkbook(content.workbook, 'Workbook'), tab.name) : undefined;
  // A width-only edit touches columns regardless of worksheet height.
  const onlyWidth = columnWidth !== undefined
    && [style, merge, rowHeight, hideRows, hideColumns, patch.format, patch.pattern, patch.decimals].every((value) => value === undefined);
  const area = formatArea(patch.range, tab, onlyWidth ? 1 : native?.rowCount ?? Math.min(sheetLimits.rows, Math.max(60, tab.rows + 20)));
  if (native && (area.row >= native.rowCount! || area.column >= native.columnCount!)) {
    throw new Error('The range is outside the workbook.');
  }
  if (area.size > sheetLimits.cells) throw new Error('Format up to 200,000 cells per edit.');
  return { ...patch, range: area.range };
}

function deletionSpan(patch: DeletionPatch) {
  return patch.op === 'sheet.delete_rows'
    ? { axis: 'row' as const, ...editorBounds(patch.rows.replace(/\d+/gu, 'A$&')) }
    : { axis: 'column' as const, ...editorBounds(patch.columns.replace(/[A-Z]+/giu, '$&1')) };
}

function deletionSize(content: WorkbookContent, tab: Worksheet) {
  const saved = nativeTab(savedGrid(content), tab.name);
  const native = nativeTab(restoreWorkbook(content.workbook, 'Workbook'), tab.name)!;
  return {
    rowCount: Math.min(sheetLimits.rows, Math.max(tab.rows, saved?.rowCount ?? native.rowCount!)),
    columnCount: Math.min(sheetLimits.columns, Math.max(tab.columns, saved?.columnCount ?? native.columnCount!)),
  };
}

function checkDeletion(content: WorkbookContent, patch: DeletionPatch) {
  const tab = worksheet(content, patch.sheet);
  const { axis, start, end } = deletionSpan(patch);
  const { rowCount, columnCount } = deletionSize(content, tab);
  const limit = axis === 'row' ? rowCount : columnCount;
  const count = end[axis] - start[axis] + 1;
  if (end[axis] >= limit) throw new Error('The range is outside the workbook.');
  if (count === limit) throw new Error('Keep at least one row and one column.');
  // Charts live outside the native grid, so the engine cannot shift their source references.
  const firstSheet = content.workbook.worksheets[0]?.name;
  if (content.charts.some((chart) => (chart.sheet ?? firstSheet) === tab.name
    && bounds(chart.range).end[axis] >= start[axis])) {
    throw new Error('This deletion would move or remove chart data.');
  }
  return { name: tab.name, rowCount: axis === 'row' ? rowCount - count : rowCount, columnCount: axis === 'column' ? columnCount - count : columnCount };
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

/** A revision parsed for this edit alone needs no second copy of a large workbook. */
function workbookEditInput(content: WorkbookContent, patch: SheetPatch, owned: boolean) {
  // Keep the old worksheet records for the hidden-data check. Jini appends past existing cells and merges in place.
  const inPlace = owned && ['sheet.edit', 'sheet.set_range', 'sheet.add_rows'].includes(patch.op);
  const previous = inPlace ? { ...content, workbook: { ...content.workbook,
    worksheets: content.workbook.worksheets.map((tab) => ({ ...tab })) } } : content;
  return { inPlace, previous };
}

export async function patchWorkbook(content: WorkbookContent, patch: SheetPatch, calculate = calculateWorkbook, imported: readonly string[] = [], owned = false) {
  checkProtectionPoints(content, patch);
  if (patch.op === 'sheet.manage_sheet') checkTabManagement(content, patch, imported);
  if (patch.op === 'sheet.format') patch = boundedFormat(content, patch, imported);
  const deletion = patch.op === 'sheet.delete_rows' || patch.op === 'sheet.delete_columns' ? checkDeletion(content, patch) : undefined;
  checkAddition(content, patch);
  checkEmptyStringWrites(content, patch);
  // Refuses a grid from the screen with too many tabs, over-long names or over-long cell text.
  if (patch.op === 'sheet.capture') captureWorkbook(patch.grid, content.workbook.format);
  const { inPlace, previous } = workbookEditInput(content, patch, owned);
  const next = await patchJiniWorkbook(content, patch, {
    inPlace,
    allowBrokenReferences: deletion !== undefined,
    calculate: (workbook) => {
      checkWorkbookSize(workbook);
      assertNothingNewlyHidden(previous.workbook, workbook);
      return calculate(workbook);
    },
  });
  assertNothingNewlyHidden(previous.workbook, next.workbook);
  checkWorkbookSize(next.workbook);
  finalizeGrid(previous, next, patch, deletion);
  return next;
}

function finalizeGrid(content: WorkbookContent, next: WorkbookContent, patch: SheetPatch, deletion?: ReturnType<typeof checkDeletion>) {
  if (patch.op === 'sheet.add_sheet' && content.workbook.grid) {
    // Keep the old grid sparse and allocate an id before the new tab has references.
    const before = savedGrid(content);
    const id = randomUUID();
    before.sheetOrder!.push(id);
    before.sheets![id] = { id, name: patch.name };
    next.workbook.grid = JSON.stringify(before);
  }
  const { grid } = next.workbook;
  if (grid && grid !== content.workbook.grid) {
    next.workbook.grid = checkGridSize(patch.op === 'sheet.format' || deletion ? boundedGrid(grid, deletion) : grid);
  }
}

function boundedGrid(grid: string, deletion?: ReturnType<typeof checkDeletion>) {
  // Jini pads dimensions and repeats styles, which can exceed the editor's limits.
  const formatted = JSON.parse(grid) as ReturnType<typeof restoreWorkbook>;
  for (const tab of Object.values(formatted.sheets ?? {})) {
    if (tab.rowCount !== undefined) tab.rowCount = Math.min(tab.rowCount, sheetLimits.rows);
    if (tab.columnCount !== undefined) tab.columnCount = Math.min(tab.columnCount, sheetLimits.columns);
  }
  if (deletion) {
    const { name, ...dimensions } = deletion;
    Object.assign(nativeTab(formatted, name)!, dimensions);
  }
  return JSON.stringify(shareStyles(formatted));
}

export async function exportWorkbook(content: WorkbookContent, format: 'csv' | 'xlsx', name?: string, original?: Uint8Array) {
  if (format === 'csv') return { bytes: exportCsv(worksheet(content, name) as Worksheet), mime: 'text/csv' };
  return { bytes: await exportXlsx(content.workbook.worksheets as Worksheet[], original, content.workbook.grid),
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
