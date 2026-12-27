import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embeddedPatch, type WorkbookContent } from '@difm/contracts';
import { patchWorkbook, readRange } from '../adapters/views/embedded-sheets.ts';

const blank = (name: string) => ({ name, rows: 0, columns: 0, cells: [] });
const initial: WorkbookContent = { kind: 'Spreadsheet', charts: [],
  workbook: { format: 'xlsx', worksheets: [blank('Other'), blank('Budget')] } };

// Cell edits and grids saved from the screen name their sheets themselves.
const wholeWorkbook = ['sheet.edit', 'sheet.capture'];

function patch(content: WorkbookContent, op: string, input: object) {
  const data = embeddedPatch.parse({ op, ...(wholeWorkbook.includes(op) ? {} : { sheet: 'Budget' }), ...input });
  if (!data.op.startsWith('sheet.')) throw new Error('Expected a worksheet edit.');
  return patchWorkbook(content, data as Parameters<typeof patchWorkbook>[1]);
}

test('deletion shifts the right worksheet and preserves earlier revisions', async () => {
  const before = await patch(initial, 'sheet.set_range', { range: 'A1:B2', values: [[1, 2], [3, 4]] });
  const rows = await patch(before, 'sheet.delete_rows', { rows: '1:1' });
  const result = await patch(rows, 'sheet.delete_columns', { columns: 'A:A' });
  assert.deepEqual(readRange(result, 'Budget', 'A1:B2').values, [[4, null], [null, null]]);
  assert.deepEqual(readRange(rows, 'Budget', 'A1:B1').values, [[3, 4]]);
  assert.deepEqual(readRange(before, 'Budget', 'A1:B1').values, [[1, 2]]);
  assert.deepEqual(readRange(result, 'Other', 'A1').values, [[null]]);
  await assert.rejects(patch(result, 'sheet.format', { range: 'A50001', style: { bold: true } }), /outside/u);
});

test('merge, font and width survive subsequent native captures without overwriting data', async () => {
  const before = await patch(initial, 'sheet.set_range', { range: 'A1:B1', values: [['Cost', 0]] });
  await assert.rejects(patch(before, 'sheet.format', { merge: true, range: 'A1:B1' }), /would hide data/u);
  const merged = await patch(before, 'sheet.format', { merge: true, range: 'A1:A2' });
  await assert.rejects(patch(merged, 'sheet.format', { merge: true, range: 'A2:B2' }), /overlaps a merged range/u);
  const styled = await patch(merged, 'sheet.format', { range: 'A1', style: { bold: true, italic: true, fontSize: 14 } });
  const sized = await patch(styled, 'sheet.format', { range: 'B1:C1', columnWidth: 145 });
  const grid = JSON.parse(sized.workbook.grid!);
  const tab = grid.sheets[grid.sheetOrder[1]];
  const style = tab.cellData[0][0].s;
  const font = typeof style === 'string' ? grid.styles[style] : style;
  assert.deepEqual([font.bl, font.it, font.fs], [1, 1, 14]);
  assert.deepEqual([tab.columnData[1].w, tab.columnData[2].w], [145, 145]);
  assert.deepEqual(tab.mergeData.map(({ startRow, endRow }: Record<string, number>) => [startRow, endRow]), [[0, 1]]);
  assert.deepEqual(readRange(sized, 'Budget', 'A1:B1').values, [['Cost', 0]]);
});

test('nothing is written into a cell that a merge hides, by command or from the grid', async () => {
  const merged = await patch(await patch(initial, 'sheet.set_range', { range: 'A1', values: [['Title']] }), 'sheet.format', { merge: true, range: 'A1:B2' });
  const refused = /is merged and would hide|Edit the top-left cell of a merged range/u;
  await assert.rejects(patch(merged, 'sheet.set_range', { range: 'A1:B1', values: [['Title', 'hidden']] }), refused);
  await assert.rejects(patch(merged, 'sheet.edit', { edits: [{ sheet: 'Budget', row: 1, column: 0, value: 'hidden' }] }), refused);
  await assert.rejects(patch(merged, 'sheet.set_range', { range: 'B2', values: [[{ formula: '=1+1' }]] }), refused);
  const grid = JSON.parse(merged.workbook.grid!);
  grid.sheets[grid.sheetOrder[1]].cellData[0][1] = { v: 'hidden' };
  await assert.rejects(patch(merged, 'sheet.capture', { grid: JSON.stringify(grid) }), refused);
  const cleared = await patch(merged, 'sheet.set_range', { range: 'A1:B1', values: [['New', null]] });
  assert.deepEqual(readRange(cleared, 'Budget', 'A1:B1').values, [['New', null]]);
});

test('added rows start below a merge that reaches past the last filled row', async () => {
  const merged = await patch(await patch(initial, 'sheet.set_range', { range: 'A1:C1', values: [['Region', null, 'Total']] }), 'sheet.format', { merge: true, range: 'A1:B3' });
  const added = await patch(merged, 'sheet.add_rows', { values: [['North', 'East', 1], ['South', 'West', 2]] });
  assert.deepEqual(readRange(added, 'Budget', 'A1:C5').values,
    [['Region', null, 'Total'], [null, null, null], [null, null, null], ['North', 'East', 1], ['South', 'West', 2]]);
});

test('worker recalculation preserves cross-sheet formulas and the original workbook', async () => {
  const { recalculateInWorker } = await import('../adapters/views/workbook-recalculation.ts');
  const source: WorkbookContent = { kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx', worksheets: [
    { name: 'Other', rows: 1, columns: 1, cells: [{ row: 0, column: 0, value: 21 }] },
    { name: 'Budget', rows: 1, columns: 1, cells: [{ row: 0, column: 0, value: null, formula: '=Other!A1*2' }] },
  ] } };
  const local = await patchWorkbook(source, { op: 'sheet.recalc' });
  const worked = await recalculateInWorker(source);
  assert.deepEqual(worked, local);
  assert.deepEqual(readRange(worked, 'Budget', 'A1').values, [[{ formula: '=Other!A1*2', value: 42 }]]);
  assert.deepEqual(readRange(source, 'Budget', 'A1').values, [[{ formula: '=Other!A1*2', value: null }]]);
});
