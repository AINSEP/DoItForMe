import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { exportXlsx, readXlsx, readXlsxWithGrid, saveXlsx } from '../src/adapters/xlsx.ts';

async function fixture() {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Plan', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
  sheet.getCell('A1').value = { richText: [{ text: 'Trip ' }, { text: 'costs' }] };
  sheet.getCell('A1').font = { bold: true };
  sheet.mergeCells('A1:B1');
  sheet.getColumn(1).width = 22;
  sheet.getRow(2).height = 24;
  sheet.getCell('A2').value = 10;
  sheet.getCell('B2').value = { formula: 'A2*2', result: 20 };
  book.addWorksheet('Old').getCell('A1').value = 'Remove this tab';
  return new Uint8Array(await book.xlsx.writeBuffer());
}

async function reopen(bytes) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  return book;
}

test('exporting just one tab keeps formatting, merged headings, frozen panes and literal zeroes', async () => {
  const bytes = await fixture();
  const { worksheets: [plan], grid } = await readXlsxWithGrid({ bytes });
  assert.equal(plan.cells[0].value, 'Trip costs');
  assert.equal(plan.cells.length, 3);
  plan.cells[1].value = 0;
  plan.cells[2].value = 0;
  const copy = await reopen(await exportXlsx([plan], bytes, grid));
  assert.deepEqual(copy.worksheets.map((sheet) => sheet.name), ['Plan']);
  const sheet = copy.worksheets[0];
  assert.equal(sheet.getCell('A2').value, 0);
  assert.equal(sheet.getCell('B1').master.address, 'A1');
  assert.equal(sheet.getCell('A1').font.bold, true);
  assert.equal(sheet.getColumn(1).width, 22);
  assert.equal(sheet.getRow(2).height, 24);
  assert.equal(sheet.views[0].state, 'frozen');
  assert.equal(sheet.views[0].xSplit, 1);
  assert.equal(sheet.views[0].ySplit, 1);
});

test('unfreezing panes survives export while an older grid without freeze settings keeps the original panes', async () => {
  const bytes = await fixture();
  const { worksheets, grid } = await readXlsxWithGrid({ bytes });
  const data = JSON.parse(grid);
  for (const sheet of Object.values(data.sheets)) delete sheet.freeze;
  const exportBook = async () => reopen(await exportXlsx(worksheets, bytes, JSON.stringify(data)));
  assert.ok(!(await exportBook()).worksheets[0].views.some((view) => view.state === 'frozen'));
  delete data.custom.difmFreeze;
  assert.equal((await exportBook()).worksheets[0].views[0].state, 'frozen');
});

test('saving an input change clears the old formula result but keeps the expression for recalculation', async () => {
  const bytes = await fixture();
  const edits = [{ sheet: 'Plan', row: 1, column: 0, value: 13 }];
  const updated = await saveXlsx({ bytes, edits });
  const [sheet] = await readXlsx({ bytes: updated });
  assert.equal(sheet.cells[1].value, 13);
  assert.equal(sheet.cells[2].formula, '=A2*2');
  assert.equal(sheet.cells[2].value, null);
  assert.equal((await readXlsx({ bytes }))[0].cells[2].value, 20);
});

test('a write to the covered half of a merged heading is refused without losing the heading', async () => {
  const bytes = await fixture();
  const edits = [{ sheet: 'Plan', row: 0, column: 1, value: 'Wrong cell' }];
  await assert.rejects(saveXlsx({ bytes, edits }), /merged/iu);
  const [sheet] = await readXlsx({ bytes });
  assert.equal(sheet.cells[0].value, 'Trip costs');
});
