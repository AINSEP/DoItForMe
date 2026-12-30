import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { sheetGrid, type WorkbookContent } from '@difm/contracts';
import { createNodeSheetCodec, restoreWorkbook, withSheetEngine, type NativeWorksheet } from '@difm/sheets/node';
import { exportWorkbook, patchWorkbook } from '../adapters/views/embedded-sheets.ts';

// The workbook writer belongs to the sheets package, so read its output back with that package's copy.
const ExcelJS = createRequire(import.meta.resolve('@difm/sheets/node'))('exceljs');
const blank = (name: string) => ({ name, rows: 0, columns: 0, cells: [] });
const empty: WorkbookContent = { kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx', worksheets: [blank('Budget')] } };
type Patch = Parameters<typeof patchWorkbook>[1];

async function patches(content: WorkbookContent, list: Patch[]) {
  let next = content;
  for (const patch of list) next = await patchWorkbook(next, patch);
  return next;
}

/** A change made with the grid on screen: edit natively, then capture it as the editor does. */
async function onScreen(content: WorkbookContent, work: (sheet: NativeWorksheet) => void) {
  const grid = await withSheetEngine(async (_univer, api) => {
    const book = api.createWorkbook(restoreWorkbook(content.workbook, 'Workbook'));
    work(book.getSheetByName('Budget')!);
    return sheetGrid.parse(JSON.stringify(book.save()));
  });
  return patches(content, [{ op: 'sheet.capture', grid }]);
}

async function exported(content: WorkbookContent, original?: Uint8Array) {
  const { bytes } = await exportWorkbook(content, 'xlsx', undefined, original);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes as Uint8Array));
  return workbook.getWorksheet('Budget');
}

async function importedFile() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Budget');
  sheet.addRows([['spare'], ['Title'], ['Cost', 12]]);
  sheet.mergeCells('A2:B2');
  sheet.getCell('A2').font = { bold: true, size: 16, color: { argb: 'FFFF0000' } };
  sheet.getCell('A2').alignment = { horizontal: 'center' };
  sheet.getCell('B3').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00FF00' } };
  sheet.getCell('B3').border = { bottom: { style: 'thin' } };
  sheet.getCell('B3').numFmt = '0.00';
  sheet.getColumn(2).width = 30;
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  const codec = createNodeSheetCodec({});
  const worksheets = await codec.open({ bytes, format: 'xlsx' });
  const grid = await codec.grid({ bytes, format: 'xlsx', worksheets });
  return { bytes, content: { kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx', worksheets, grid } } satisfies WorkbookContent };
}

test('formatting set with commands and on screen reaches the export', async () => {
  const made = await patches(empty, [
    { op: 'sheet.set_range', sheet: 'Budget', range: 'A1', values: [['Cost']] },
    { op: 'sheet.format', sheet: 'Budget', range: 'A1:B1', merge: true },
    { op: 'sheet.format', sheet: 'Budget', range: 'A1', style: { bold: true, italic: true, fontSize: 18 } },
    { op: 'sheet.format', sheet: 'Budget', range: 'C1', columnWidth: 145 },
  ]);
  const painted = await onScreen(made, (sheet) => {
    sheet.getRange(0, 0).setBackground('#ffff00');
    sheet.getRange(0, 0).setHorizontalAlignment('center');
    sheet.insertRows(0, 1);
    sheet.insertColumns(0, 1);
  });
  const sheet = await exported(painted);
  const cell = sheet.getCell('B2');
  assert.deepEqual(sheet.model.merges, ['B2:C2']);
  assert.deepEqual([cell.value, cell.font.bold, cell.font.italic, cell.font.size], ['Cost', true, true, 18]);
  assert.equal(cell.fill.fgColor.argb, 'FFFFFF00');
  assert.equal(cell.alignment.horizontal, 'center');
  assert.equal(Math.round(sheet.getColumn(4).width), 20);
});

test('imported formatting follows rows and columns that are deleted or moved', async () => {
  const { bytes, content } = await importedFile();
  const deleted = await patches(content, [{ op: 'sheet.delete_rows', sheet: 'Budget', rows: '1:1' }]);
  const moved = await onScreen(deleted, (sheet) => { sheet.moveRows(sheet.getRange(1, 0, 1, 1), 0); });
  const sheet = await exported(deleted, bytes);
  assert.deepEqual(sheet.model.merges, ['A1:B1']);
  assert.deepEqual([sheet.getCell('A1').font.bold, sheet.getCell('A1').font.size, sheet.getCell('A1').font.color.argb], [true, 16, 'FFFF0000']);
  assert.equal(sheet.getCell('A1').alignment.horizontal, 'center');
  const value = sheet.getCell('B2');
  assert.deepEqual([value.value, value.fill.fgColor.argb, value.border.bottom.style, value.numFmt], [12, 'FF00FF00', 'thin', '0.00']);
  assert.equal(sheet.getCell('B3').fill?.pattern, undefined);
  assert.equal(Math.round(sheet.getColumn(2).width), 30);
  const after = await exported(moved, bytes);
  assert.deepEqual(after.model.merges, ['A2:B2']);
  assert.deepEqual([after.getCell('B1').value, after.getCell('B1').fill.fgColor.argb, after.getCell('B1').border.bottom.style], [12, 'FF00FF00', 'thin']);
  assert.equal(after.getCell('A2').font.size, 16);
});

test('a file too richly styled for the grid limit still has its merges checked', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Budget');
  for (let row = 0; row < 2_000; row++) sheet.addRow(Array.from({ length: 64 }, () => 1));
  sheet.eachRow((line: { eachCell(work: (cell: object) => void): void }) => line.eachCell((cell) => {
    Object.assign(cell, { font: { bold: true, name: 'Calibri' }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00FF00' } } });
  }));
  sheet.mergeCells('A2001:B2001');
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  const codec = createNodeSheetCodec({});
  const worksheets = await codec.open({ bytes, format: 'xlsx' });
  const grid = await codec.grid({ bytes, format: 'xlsx', worksheets });
  assert.equal(JSON.parse(grid!).custom.difmLayout, undefined, 'the fixture must be too large to carry its styles');
  const content: WorkbookContent = { kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx', worksheets, grid } };
  await assert.rejects(patches(content, [{ op: 'sheet.set_range', sheet: 'Budget', range: 'B2001', values: [['hidden']] }]), /is merged and would hide|merged range/u);
  const kept = await exported(content, bytes);
  assert.equal(kept.getCell('A1').fill.fgColor.argb, 'FF00FF00');
});

// Text that a spreadsheet would read as a number, boolean or formula, after one ordinary word.
const texts = ['Category', '007', '1e5', 'true', '=A1'];
// Text starting with "=" keeps its marker: without it the cell editor commits the text as a formula.
const onTheBar = ['Category', '007', '1e5', 'true', "'=A1"];

function textContent(grid?: string): WorkbookContent {
  const cells = texts.map((value, row) => ({ row, column: 0, value }));
  return { kind: 'Spreadsheet', charts: [],
    workbook: { format: 'xlsx', grid, worksheets: [{ name: 'Budget', rows: texts.length, columns: 1, cells }] } };
}

/** What the formula bar and cell editor put in front of the person, and the grid saved afterwards. */
function textOnScreen(source: WorkbookContent, work: (sheet: NativeWorksheet) => void = () => {}) {
  return withSheetEngine(async (_univer, api) => {
    const book = api.createWorkbook(restoreWorkbook(source.workbook, 'Workbook'));
    const sheet = book.getSheetByName('Budget')!;
    work(sheet);
    const core = sheet.getSheet();
    const shown = texts.map((_text, row) => core.getCellDocumentModelWithFormula(core.getCellRaw(row, 0)!, row, 0)!
      .documentModel!.getBody()!.dataStream.replace(/\r\n$/u, ''));
    return { shown, grid: sheetGrid.parse(JSON.stringify(book.save())) };
  });
}

async function exportedColumns(source: WorkbookContent) {
  const xlsx = await exportWorkbook(source, 'xlsx');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(xlsx.bytes as Uint8Array));
  const sheet = workbook.getWorksheet('Budget');
  const csv = await exportWorkbook(source, 'csv');
  return { xlsx: texts.map((_text, row) => sheet.getCell(row + 1, 1).value),
    csv: new TextDecoder().decode(csv.bytes as Uint8Array).trim().split('\n').map((line) => line.split(',')[0]) };
}

async function assertStaysText(source: WorkbookContent) {
  const opened = await textOnScreen(source, (sheet) => { sheet.getRange(0, 1).setValue(5); });
  assert.deepEqual(opened.shown, onTheBar);
  const saved = await patchWorkbook(source, { op: 'sheet.capture', grid: opened.grid });
  assert.deepEqual(saved.workbook.worksheets[0]!.cells.filter(({ column }) => column === 0)
    .map(({ value, formula }) => [value, formula]), texts.map((text) => [text, undefined]));
  assert.deepEqual((await textOnScreen(saved)).shown, onTheBar);
  const out = await exportedColumns(saved);
  assert.deepEqual(out.xlsx, texts);
  // CSV keeps its guard against a spreadsheet program reading exported text as a formula.
  assert.deepEqual(out.csv, ['Category', '007', '1e5', 'true', "'=A1"]);
}

test('plain text shows without a marker and stays text through edit, save, re-open and export', async () => {
  await assertStaysText(textContent());
});

test('a grid saved with forced text shows plain text without a marker and keeps it text', async () => {
  const saved = JSON.parse((await textOnScreen(textContent())).grid) as { sheets: Record<string, { cellData: Record<string, Record<string, { t: number }>> }> };
  for (const row of texts.keys()) saved.sheets['sheet-0']!.cellData[row]![0]!.t = 4;
  await assertStaysText(textContent(JSON.stringify(saved)));
});

test('leading zeros imported from a workbook stay text, also when that cell is typed over in a text format', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Budget');
  sheet.addRows(texts.map((text) => [text]));
  sheet.getCell('A2').numFmt = '@';
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  const codec = createNodeSheetCodec({});
  const worksheets = await codec.open({ bytes, format: 'xlsx' });
  const grid = await codec.grid({ bytes, format: 'xlsx', worksheets });
  const imported: WorkbookContent = { kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx', worksheets, grid } };
  await assertStaysText(imported);
  const typed = await textOnScreen(imported, (native) => { native.getRange(1, 0).setValue('008'); });
  assert.equal(typed.shown[1], '008');
});


test('incomplete imported layouts refuse unmerge and unhide before saving', async () => {
  const { content } = await importedFile();
  const grid = JSON.parse(content.workbook.grid!);
  delete grid.custom.difmLayout;
  const incomplete = { ...content, workbook: { ...content.workbook, grid: JSON.stringify(grid) } };
  for (const fields of [{ merge: false }, { hideRows: false }, { hideColumns: false }]) {
    const patch = { op: 'sheet.format', range: 'A2:B2', ...fields } as const;
    await assert.rejects(patchWorkbook(incomplete, patch, undefined, ['Budget']), /incomplete imported layout/u);
    await patchWorkbook(content, patch, undefined, ['Budget']);
  }
});

test('imported tabs keep the source name and order needed to replay XLSX formatting', async () => {
  const { content, bytes } = await importedFile();
  const imported = ['Budget'];
  await assert.rejects(patchWorkbook(content, { op: 'sheet.manage_sheet', action: 'rename', name: 'Renamed' },
    undefined, imported), /imported worksheet/u);
  await assert.rejects(patchWorkbook(content, { op: 'sheet.manage_sheet', action: 'move', position: 1 },
    undefined, imported), /imported worksheet/u);
  const added = await patchWorkbook(content, { op: 'sheet.add_sheet', name: 'Local' });
  const renamed = await patchWorkbook(added, { op: 'sheet.manage_sheet', action: 'rename', sheet: 'Local', name: 'New' },
    undefined, imported);
  assert.deepEqual(renamed.workbook.worksheets.map(({ name }) => name), ['Budget', 'New']);
  assert.equal((await exported(renamed, bytes)).getCell('A2').font.bold, true);
});
