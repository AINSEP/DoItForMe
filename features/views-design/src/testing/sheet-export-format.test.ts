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
  for (const patch of list) next = await patchWorkbook(next, patch, blank);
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
    { op: 'sheet.merge_cells', sheet: 'Budget', range: 'A1:B1' },
    { op: 'sheet.style', sheet: 'Budget', range: 'A1', bold: true, italic: true, fontSize: 18 },
    { op: 'sheet.set_column_width', sheet: 'Budget', start: 3, count: 1, pixels: 145 },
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
  const deleted = await patches(content, [{ op: 'sheet.delete_rows', sheet: 'Budget', start: 1, count: 1 }]);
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
  await assert.rejects(patches(content, [{ op: 'sheet.set_range', sheet: 'Budget', range: 'B2001', values: [['hidden']] }]), /merged range/u);
  const kept = await exported(content, bytes);
  assert.equal(kept.getCell('A1').fill.fgColor.argb, 'FF00FF00');
});
