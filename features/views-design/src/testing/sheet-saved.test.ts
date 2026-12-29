import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { WorkbookContent } from '@difm/contracts';
import { createNodeSheetCodec, restoreWorkbook } from '@difm/sheets/node';
import { bindEditorStore } from '../adapters/views/embedded-store.ts';
import { exportWorkbook, patchWorkbook } from '../adapters/views/embedded-sheets.ts';

// Written by the app's own sheet code before the switch to @jini-ai/office, from an imported XLSX.
const saved = readFileSync(new URL('./fixtures/saved-sheet.json', import.meta.url), 'utf8');
const ExcelJS = createRequire(import.meta.resolve('@difm/sheets/node'))('exceljs');

function reopen(content: WorkbookContent, patch: Parameters<typeof patchWorkbook>[1]) {
  const db = new DatabaseSync(':memory:');
  const editors = bindEditorStore(db, () => {});
  const state = editors.open('sheet', content, null);
  return patchWorkbook(state.content as WorkbookContent, patch).then((next) => {
    editors.commit({ key: 'sheet', state, next, pending: 0, label: patch.op });
    return bindEditorStore(db, () => {}).get('sheet')!.content as WorkbookContent;
  });
}

async function exported(content: WorkbookContent, original?: Uint8Array) {
  const { bytes } = await exportWorkbook(content, 'xlsx', undefined, original);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes as Uint8Array));
  return workbook;
}

test('a sheet saved before the switch keeps everything except the edited cell', async () => {
  const before = JSON.parse(saved) as WorkbookContent;
  const after = await reopen(before, { op: 'sheet.set_range', sheet: 'Budget', range: 'B3', values: [[350]] });

  const expected = structuredClone(before);
  const [budget, , summary] = expected.workbook.worksheets;
  budget!.cells.find(({ row, column }) => row === 2 && column === 1)!.value = 350;
  budget!.cells.find(({ row, column }) => row === 3 && column === 1)!.value = 1550;
  summary!.cells.find(({ row, column }) => row === 0 && column === 1)!.value = 3100;
  // The grid string, with its styles, merges, sizes and file origins, is untouched; so are the charts.
  assert.deepEqual(after, expected);

  const screen = restoreWorkbook(after.workbook, 'Workbook');
  const [budgetTab, notesTab] = screen.sheetOrder!.map((id) => screen.sheets![id]!);
  assert.equal(budgetTab!.cellData![2]![1]!.v, 350);
  // Number-like text stays text, without the forced-text marker.
  assert.deepEqual([budgetTab!.cellData![1]![2]!.v, budgetTab!.cellData![1]![2]!.t], ['007', 1]);
  assert.deepEqual([notesTab!.cellData![2]![1]!.v, notesTab!.cellData![2]![1]!.t], ['12/05', 1]);

  const file = await exported(after);
  const sheet = file.getWorksheet('Budget');
  assert.equal(sheet.getCell('C3').value, '1e3');
  assert.equal(sheet.getCell('A1').font.size, 16);
  assert.match(sheet.getCell('B2').numFmt, /€/u);
  assert.equal(sheet.getColumn(2).width, 30);
  assert.equal(sheet.getRow(3).height, 30);
  assert.equal(file.getWorksheet('Summary').getCell('B2').isMerged, true);
});

test('a new style on a saved sheet keeps its file origins and shows text without a marker', async () => {
  const written = await reopen(JSON.parse(saved) as WorkbookContent,
    { op: 'sheet.set_range', sheet: 'Budget', range: 'A5', values: [['0042']] });
  const styled = await reopen(written, { op: 'sheet.format', sheet: 'Budget', range: 'A5', style: { underline: true } });
  const grid = JSON.parse(styled.workbook.grid!);
  assert.equal(grid.custom.difmLayout, true);
  assert.deepEqual(grid.sheets['sheet-0'].cellData[0][0].custom, { difmOrigin: [0, 0] });
  const cell = restoreWorkbook(styled.workbook, 'Workbook').sheets!['sheet-0']!.cellData![4]![0]!;
  assert.deepEqual([cell.v, cell.t], ['0042', 1]);
  assert.equal((await exported(styled)).getWorksheet('Budget').getCell('A5').font.underline, true);
});

test('recalculation round-trips an imported workbook with both hiding levels and hidden axes', async () => {
  const fixture = JSON.parse(saved) as WorkbookContent;
  const source = await exported(fixture);
  source.getWorksheet('Notes').state = 'veryHidden';
  source.getWorksheet('Summary').state = 'hidden';
  source.getWorksheet('Budget').getRow(4).hidden = true;
  source.getWorksheet('Budget').getColumn(3).hidden = true;
  const bytes = new Uint8Array(await source.xlsx.writeBuffer());
  const codec = createNodeSheetCodec({});
  const worksheets = await codec.open({ bytes, format: 'xlsx' });
  const grid = await codec.grid({ bytes, format: 'xlsx', worksheets });
  assert.ok(grid);
  // Use the serialized representation the editor opens from a saved revision.
  const imported = JSON.parse(JSON.stringify({
    ...fixture, workbook: { ...fixture.workbook, grid, worksheets },
  })) as WorkbookContent;

  const reopened = await reopen(imported, { op: 'sheet.set_range', sheet: 'Budget', range: 'B3', values: [[350]] });
  const expected = structuredClone(imported);
  expected.workbook.worksheets[0]!.cells.find(({ row, column }) => row === 2 && column === 1)!.value = 350;
  expected.workbook.worksheets[0]!.cells.find(({ row, column }) => row === 3 && column === 1)!.value = 1550;
  expected.workbook.worksheets[2]!.cells.find(({ row, column }) => row === 0 && column === 1)!.value = 3100;
  assert.deepEqual(reopened, expected);
  const file = await exported(reopened, bytes);
  assert.deepEqual(file.worksheets.map(({ name, state }) => [name, state]),
    [['Budget', 'visible'], ['Notes', 'veryHidden'], ['Summary', 'hidden']]);
  const budget = file.getWorksheet('Budget');
  assert.equal(budget.getRow(4).hidden, true);
  assert.equal(budget.getColumn(3).hidden, true);
  assert.equal(budget.getCell('B3').value, 350);
  assert.deepEqual(budget.getCell('B4').value, { formula: 'SUM(B2:B3)', result: 1550 });
  assert.equal(budget.getCell('C3').value, '1e3');
  assert.deepEqual(budget.getCell('A1').style, source.getWorksheet('Budget').getCell('A1').style);
  assert.equal(file.getWorksheet('Summary').getCell('B2').isMerged, true);
  assert.deepEqual(file.getWorksheet('Summary').getCell('B1').value, { formula: 'Budget!B4*2', result: 3100 });
});
