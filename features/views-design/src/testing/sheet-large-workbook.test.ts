import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { sheetGrid, type WorkbookContent } from '@difm/contracts';
import { createNodeSheetCodec, restoreWorkbook, withSheetEngine } from '@difm/sheets/node';
import { exportWorkbook, patchWorkbook } from '../adapters/views/embedded-sheets.ts';

const ExcelJS = createRequire(import.meta.resolve('@difm/sheets/node'))('exceljs');
const blank = (name: string) => ({ name, rows: 0, columns: 0, cells: [] });
type Cell = { value: unknown; font: object; fill: object; alignment: object; numFmt: string; border: object };

/** An ordinary report: a few repeating styles over every cell. */
async function styledFile(rows: number, columns: number) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Budget');
  for (let row = 0; row < rows; row++) sheet.addRow(Array.from({ length: columns }, (_, column) => column % 3 ? row * column : `Item ${row}-${column}`));
  sheet.eachRow((line: { eachCell(work: (cell: Cell, column: number) => void): void }, row: number) => line.eachCell((cell, column) => {
    cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF1F2937' }, bold: row === 1 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: row % 2 ? 'FFF3F4F6' : 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle' };
    if (column % 3 !== 2) cell.numFmt = '#,##0.00';
    cell.border = { bottom: { style: 'thin' } };
  }));
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  const codec = createNodeSheetCodec({});
  const worksheets = await codec.open({ bytes, format: 'xlsx' });
  const grid = await codec.grid({ bytes, format: 'xlsx', worksheets });
  const content: WorkbookContent = { kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx', worksheets, grid } };
  return { bytes, content };
}

const parsed = (grid?: string) => JSON.parse(grid!) as { custom?: Record<string, unknown>; styles?: object; sheets: Record<string, { cellData: Record<number, Record<number, { s?: unknown }>> }> };

/** Edit on screen and capture, as the editor does. */
function editedGrid(content: WorkbookContent, value: number) {
  return withSheetEngine(async (_univer, api) => {
    const book = api.createWorkbook(restoreWorkbook(content.workbook, 'Workbook'));
    book.getSheetByName('Budget')!.getRange(1, 1).setValue(value);
    return JSON.stringify(book.save());
  });
}

test('an ordinary styled workbook of 850 by 58 keeps its styles and still saves an edit', async () => {
  const { bytes, content } = await styledFile(850, 58);
  const grid = parsed(content.workbook.grid);
  assert.equal(grid.custom?.['difmLayout'], true, 'the styles were dropped');
  assert.equal(typeof grid.sheets['sheet-0']!.cellData[849]![57]!.s, 'string');
  const next = await patchWorkbook(content, { op: 'sheet.capture', grid: sheetGrid.parse(await editedGrid(content, 4242)) });
  const out = await exportWorkbook(next, 'xlsx', undefined, bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(out.bytes as Uint8Array));
  const sheet = workbook.getWorksheet('Budget');
  assert.equal(sheet.getCell('B2').value, 4242);
  assert.deepEqual([sheet.getCell('BF850').fill.fgColor.argb, sheet.getCell('BF850').border.bottom.style], ['FFFFFFFF', 'thin']);
});

test('a workbook whose styles cannot fit says so in its grid', async () => {
  const { content } = await styledFile(2_000, 64);
  assert.equal(parsed(content.workbook.grid).custom?.['difmStylesOmitted'], true);
});

test('number formats over a large range stay within the grid limit', async () => {
  const { content } = await styledFile(850, 58);
  const next = await patchWorkbook(content, { op: 'sheet.format', sheet: 'Budget', range: 'A1:BF850', format: 'percent' });
  assert.ok(next.workbook.grid!.length <= 6_000_000, `${next.workbook.grid!.length}`);
});

test('a large format edit can save its layout without duplicating cell text', async () => {
  const { content } = await styledFile(10, 3);
  const text = 'x'.repeat(30_000);
  const full = { ...content, workbook: { ...content.workbook, worksheets: [{ name: 'Budget', rows: 210, columns: 1,
    cells: Array.from({ length: 210 }, (_, row) => ({ row, column: 0, value: text })) }] } };
  const next = await patchWorkbook(full, { op: 'sheet.format', sheet: 'Budget', range: 'A1', style: { bold: true } });
  assert.ok(next.workbook.grid!.length <= 6_000_000);
  assert.deepEqual(next.workbook.worksheets, full.workbook.worksheets);
  const restored = restoreWorkbook(next.workbook, 'Workbook');
  assert.equal(restored.sheets!['sheet-0']!.cellData![209]![0]!.v, text);
  const style = restored.sheets!['sheet-0']!.cellData![0]![0]!.s;
  assert.equal((typeof style === 'string' ? restored.styles![style] : style)?.bl, 1);
});

test('an owned large append keeps the existing cell array', async () => {
  const cells = Array.from({ length: 45_000 }, (_, row) => ({ row, column: 0, value: row }));
  const content: WorkbookContent = { kind: 'Spreadsheet', charts: [],
    workbook: { format: 'xlsx', worksheets: [{ name: 'Budget', rows: cells.length, columns: 1, cells }] } };
  const next = await patchWorkbook(content, { op: 'sheet.add_rows', values: [[45_000]] }, undefined, [], true);
  assert.equal(next.workbook.worksheets[0]!.cells, cells);
  assert.equal(cells.length, 45_001);
  assert.deepEqual(cells[45_000], { row: 45_000, column: 0, value: 45_000 });
});
