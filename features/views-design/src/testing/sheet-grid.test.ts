import { convertSavedGrid } from '@jini-ai/office/spreadsheets';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embeddedPatch, type WorkbookContent } from '@difm/contracts';
import { createRequire } from 'node:module';
import { createNodeSheetCodec } from '@difm/sheets/node';
import { exportWorkbook, patchWorkbook, readRange } from '../adapters/views/embedded-sheets.ts';

// The sheets package owns ExcelJS; reading with it directly checks the file apart from the app's own reader.
const exceljs = createRequire(import.meta.resolve('@difm/sheets/node'))('exceljs') as { Workbook: new () => {
  xlsx: { load(data: ArrayBuffer): Promise<unknown> }; getWorksheet(name: string): { views: object[] } | undefined } };

const blank = (name: string) => ({ name, rows: 0, columns: 0, cells: [] });
const initial: WorkbookContent = { kind: 'Spreadsheet', charts: [],
  workbook: { format: 'xlsx', worksheets: [blank('Other'), blank('Budget')] } };

// Cell edits and grids saved from the screen name their sheets themselves.
const wholeWorkbook = ['sheet.edit', 'sheet.capture'];

/** The frozen panes the exported file opens with, for the Budget tab. */
async function panes(bytes: Uint8Array) {
  const workbook = new exceljs.Workbook();
  await workbook.xlsx.load(new Uint8Array(bytes).buffer);
  const view = workbook.getWorksheet('Budget')!.views[0] as { state?: string; ySplit?: number; xSplit?: number } | undefined;
  return [view?.state, view?.ySplit, view?.xSplit];
}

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
  await assert.rejects(patch(result, 'sheet.delete_rows', { rows: '50001:50001' }), /outside/u);
});

test('deleting a referenced row or column stores #REF! in surviving formulas', async () => {
  const values = await patch(initial, 'sheet.set_range', { range: 'A1:B2', values: [[1, 2], [3, 4]] });
  const before = await patch(values, 'sheet.set_range', { sheet: 'Other', range: 'A1', values: [[{ formula: '=Budget!A1' }]] });
  for (const [op, span] of [
    ['sheet.delete_rows', { rows: '1:1' }],
    ['sheet.delete_columns', { columns: 'A:A' }],
  ] as const) {
    const after = await patch(before, op, span);
    assert.deepEqual(readRange(after, 'Other', 'A1').values, [[{ formula: '=#REF!', value: '#REF!' }]]);
  }
  assert.deepEqual(readRange(before, 'Other', 'A1').values, [[{ formula: '=Budget!A1', value: 1 }]]);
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

test('deletion keeps at least one row and column and refuses to move chart data', async () => {
  const before = await patch(initial, 'sheet.set_range', { range: 'A1:B1', values: [['Data', 2]] });
  await assert.rejects(patch(before, 'sheet.delete_rows', { rows: '1:60' }), /Keep at least one/u);
  await assert.rejects(patch(before, 'sheet.delete_columns', { columns: 'A:Z' }), /Keep at least one/u);
  await assert.rejects(patch(before, 'sheet.delete_rows', { rows: '61:61' }), /outside/u);
  await assert.rejects(patch(before, 'sheet.delete_columns', { columns: 'AA:AA' }), /outside/u);
  const chart = await patch(before, 'sheet.add_chart', { range: 'B3:C4', title: 'Data', style: 'bar' });
  await assert.rejects(patch(chart, 'sheet.delete_rows', { rows: '1:1' }), /move or remove chart data/u);
  await assert.rejects(patch(chart, 'sheet.delete_columns', { columns: 'B:C' }), /move or remove chart data/u);
  const after = await patch(chart, 'sheet.delete_rows', { rows: '5:5' });
  assert.deepEqual(after.charts, chart.charts);
});

test('empty strings cannot be hidden by a merge or written beneath one', async () => {
  const before = await patch(initial, 'sheet.set_range', { range: 'A1:B1', values: [['Title', '']] });
  await assert.rejects(patch(before, 'sheet.format', { range: 'A1:B1', merge: true }), /merged range|would hide data/u);
  const merged = await patch(initial, 'sheet.format', { range: 'A1:B1', merge: true });
  await assert.rejects(patch(merged, 'sheet.set_range', { range: 'B1', values: [['']] }), /merged range|would hide data/u);
  await assert.rejects(patch(merged, 'sheet.edit', { edits: [{ sheet: 'Budget', row: 0, column: 1, value: '' }] }), /merged range|would hide data/u);
});

test('re-adding a tab name after rename, move and deletion keeps both tabs on a grid rewrite', async () => {
  const source = { ...initial, workbook: { ...initial.workbook, worksheets: [blank('Other')] } };
  const add = (content: WorkbookContent) => patchWorkbook(content, { op: 'sheet.add_sheet', name: 'Tmp' });
  const first = await add(source);
  const filled = await patch(first, 'sheet.set_range', { sheet: 'Tmp', range: 'A1', values: [['Saved']] });
  const renamed = await patch(filled, 'sheet.manage_sheet', { sheet: 'Tmp', action: 'rename', name: 'Retained' });
  const moved = await patch(renamed, 'sheet.manage_sheet', { sheet: 'Retained', action: 'move', position: 0 });
  const deleted = await patch(moved, 'sheet.manage_sheet', { sheet: 'Other', action: 'delete' });
  const again = await add(deleted);
  const formatted = await patch(again, 'sheet.format', { sheet: 'Tmp', range: 'A1', style: { bold: true } });
  const { sheetOrder, sheets } = JSON.parse(formatted.workbook.grid!);
  assert.equal(new Set(sheetOrder).size, 2);
  assert.deepEqual(sheetOrder.map((id: string) => sheets[id].name), ['Retained', 'Tmp']);
  assert.equal(sheets[sheetOrder[0]].cellData[0][0].v, 'Saved');
});

test('whole-axis formatting stays within editor limits', async () => {
  const before = await patch(initial, 'sheet.set_range', { range: 'IV1', values: [[1]] });
  const formatted = await patch(before, 'sheet.format', { range: '1:1', style: { bold: true } });
  const grid = JSON.parse(formatted.workbook.grid!);
  const tab = grid.sheets[grid.sheetOrder[1]];
  assert.equal(tab.columnCount, 256);
  assert.equal(Object.keys(tab.cellData[0]).length, 256);
  const tall = await patch(initial, 'sheet.set_range', { range: 'A50000', values: [[1]] });
  const column = await patch(tall, 'sheet.format', { range: 'A:A', style: { bold: true } });
  const tallGrid = JSON.parse(column.workbook.grid!);
  const tallTab = tallGrid.sheets[tallGrid.sheetOrder[1]];
  assert.equal(tallTab.rowCount, 50000);
  assert.equal(Object.keys(tallTab.cellData).length, 50000);
});

test('chart sources stay within editor dimensions', async () => {
  await assert.rejects(patch(initial, 'sheet.add_chart', { range: 'A50001:B50001', title: 'Data', style: 'line' }), /outside/u);
  await assert.rejects(patch(initial, 'sheet.add_chart', { range: 'IV1:IW1', title: 'Data', style: 'line' }), /outside/u);
});

test('out-of-bounds writes are refused before recalculation', async (t) => {
  const calculate = t.mock.fn(async (workbook: WorkbookContent['workbook']) => workbook);
  const values = [[{ formula: '=1+1' }]];
  for (const range of ['A50001', 'IW1', 'IV1000']) {
    await assert.rejects(patchWorkbook(initial, { op: 'sheet.set_range', range, values }, calculate), /cell limit/u);
  }
  const before = await patch(initial, 'sheet.set_range', { sheet: 'Other', range: 'D50000', values: [[1]] });
  await assert.rejects(patchWorkbook(before, { op: 'sheet.set_range', sheet: 'Budget', range: 'A1', values }, calculate), /total cell limit/u);
  assert.equal(calculate.mock.callCount(), 0);

  await patchWorkbook(initial, { op: 'sheet.set_range', range: 'A1', values }, calculate);
  assert.equal(calculate.mock.callCount(), 1);
});

test('frozen panes set by command are saved in XLSX, loaded again and removed again', async () => {
  const values = await patch(initial, 'sheet.set_range', { range: 'A1:B2', values: [['Item', 'Cost'], ['Rent', 1]] });
  const frozen = await patch(values, 'sheet.format', { range: 'A1', freeze: { rows: 1, columns: 2 } });
  const { bytes } = await exportWorkbook(frozen, 'xlsx');
  assert.deepEqual(await panes(bytes), ['frozen', 1, 2]);

  const codec = createNodeSheetCodec({});
  const worksheets = await codec.open({ format: 'xlsx', bytes });
  const grid = await codec.grid({ format: 'xlsx', bytes, worksheets });
  const imported: WorkbookContent = { ...initial, workbook: { format: 'xlsx', worksheets, grid } };
  assert.deepEqual(await panes((await exportWorkbook(imported, 'xlsx', undefined, bytes)).bytes), ['frozen', 1, 2]);
  const unfrozen = await patch(imported, 'sheet.format', { range: 'A1', freeze: { rows: 0, columns: 0 } });
  assert.deepEqual(await panes((await exportWorkbook(unfrozen, 'xlsx', undefined, bytes)).bytes), ['normal', undefined, undefined]);
});

test('a grid saved before frozen panes were carried keeps the panes of its file', async () => {
  const { bytes } = await exportWorkbook(await patch(initial, 'sheet.format', { range: 'A1', freeze: { rows: 3, columns: 0 } }), 'xlsx');
  const codec = createNodeSheetCodec({});
  const worksheets = await codec.open({ format: 'xlsx', bytes });
  const grid = JSON.parse((await codec.grid({ format: 'xlsx', bytes, worksheets }))!);
  delete grid.custom.difmFreeze;
  for (const tab of Object.values<{ freeze?: object }>(grid.sheets)) tab.freeze = { xSplit: 0, ySplit: 0, startRow: -1, startColumn: -1 };
  const older: WorkbookContent = { ...initial, workbook: { format: 'xlsx', worksheets, grid: JSON.stringify(grid) } };
  assert.deepEqual(await panes((await exportWorkbook(older, 'xlsx', undefined, bytes)).bytes), ['frozen', 3, 0]);
});


test('Jini permits unrelated edits and refuses writes to a protected sheet or range', async () => {
  const before = await patch(initial, 'sheet.format', { range: 'A1', style: { bold: true } });
  for (const name of ['SHEET_WORKSHEET_PROTECTION_PLUGIN', 'SHEET_RANGE_PROTECTION_PLUGIN']) {
    const grid = JSON.parse(before.workbook.grid!);
    const subUnitId = grid.sheetOrder[1];
    const rule = name === 'SHEET_WORKSHEET_PROTECTION_PLUGIN'
      ? { subUnitId, permissionId: 'locked' }
      : { ranges: [{ startRow: 0, endRow: 2, startColumn: 0, endColumn: 0 }] };
    grid.resources = [{ name, data: JSON.stringify({ [subUnitId]: [rule] }) }];
    const content = { ...before, workbook: { ...before.workbook, grid: JSON.stringify(grid) } };
    for (const [op, args] of [
      ['sheet.delete_rows', { rows: '1:1' }],
      ['sheet.format', { range: 'A1:B1', merge: true }],
      ['sheet.format', { range: 'A1', columnWidth: 100 }],
      ['sheet.format', { range: 'A1', format: 'number' }],
      ['sheet.set_range', { range: 'A1', values: [[1]] }],
      ['sheet.add_rows', { values: [[1]] }],
    ] as const) {
      await assert.rejects(patch(content, op, args), /protected/u);
      await patch(content, op, { ...args, sheet: 'Other' });
    }
  }
});

test('the app still refuses edits with saved worksheet permission points', async () => {
  const before = await patch(initial, 'sheet.format', { range: 'A1', style: { bold: true } });
  const grid = JSON.parse(before.workbook.grid!);
  grid.resources = [{ name: 'SHEET_WORKSHEET_PROTECTION_POINT_PLUGIN',
    data: JSON.stringify({ [grid.sheetOrder[1]]: { edit: false } }) }];
  const content = { ...before, workbook: { ...before.workbook, grid: JSON.stringify(grid) } };
  await assert.rejects(patch(content, 'sheet.set_range', { range: 'A1', values: [[1]] }), /protected/u);
});

test('empty native protection maps do not block edits after unprotecting a range', async () => {
  const before = await patch(initial, 'sheet.format', { range: 'A1', style: { bold: true } });
  const grid = JSON.parse(before.workbook.grid!);
  grid.resources = [{ name: 'SHEET_RANGE_PROTECTION_PLUGIN', data: JSON.stringify({ [grid.sheetOrder[1]]: [] }) }];
  const content = { ...before, workbook: { ...before.workbook, grid: JSON.stringify(grid) } };
  const edited = await patch(content, 'sheet.set_range', { range: 'A1', values: [[1]] });
  assert.deepEqual(readRange(edited, 'Budget', 'A1').values, [[1]]);
});

test('a tab rename preserves external references and updates local references', async () => {
  const content: WorkbookContent = { ...initial, workbook: { ...initial.workbook, worksheets: [
    { name: 'Other', rows: 1, columns: 1, cells: [{ row: 0, column: 0, value: null, formula: '=[Book.xlsx]Budget!A1+Budget!A1' }] },
    blank('Budget'),
  ] } };
  const renamed = await patch(content, 'sheet.manage_sheet', { action: 'rename', name: 'Forecast' });
  assert.equal(renamed.workbook.worksheets[0]?.cells[0]?.formula, "=[Book.xlsx]Budget!A1+'Forecast'!A1");
});

test('deletions save the reduced axis and cap the other axis at the editor limit', async () => {
  const before = await patch(initial, 'sheet.set_range', { range: 'IV2', values: [[1]] });
  const rows = await patch(before, 'sheet.delete_rows', { rows: '1:1' });
  const columns = await patch(rows, 'sheet.delete_columns', { columns: 'A:B' });
  for (const [content, width] of [[rows, 256], [columns, 254]] as const) {
    const grid = JSON.parse(content.workbook.grid!);
    const { rowCount, columnCount } = grid.sheets[grid.sheetOrder[1]];
    assert.deepEqual([rowCount, columnCount], [59, width]);
  }
  assert.deepEqual(readRange(columns, 'Budget', 'IT1').values, [[1]]);
});

test('adding a tab leaves an omitted oversized grid unmaterialized', async () => {
  const cells = Array.from({ length: 250 }, (_, row) => ({ row, column: 0, value: 'x'.repeat(25_000) }));
  const content: WorkbookContent = { ...initial, workbook: { format: 'xlsx', worksheets: [
    { name: 'Large', rows: cells.length, columns: 1, cells },
  ] } };
  const next = await patchWorkbook(content, { op: 'sheet.add_sheet', name: 'Empty' });
  assert.equal(next.workbook.grid, undefined);
  assert.deepEqual(next.workbook.worksheets, [content.workbook.worksheets[0], blank('Empty')]);
});

test('layout changes stay inside the current grid and require actual style settings', async () => {
  const changes = [{ range: 'Z1:AA1', merge: true }, { range: 'A61', style: { bold: true } },
    { range: 'AA1', columnWidth: 100 }, { range: 'A61', rowHeight: 40 }];
  for (const change of changes) await assert.rejects(patch(initial, 'sheet.format', change), /outside the workbook/u);
  await assert.rejects(patch(initial, 'sheet.format', { range: 'A1', style: {} }), /font setting/u);
});

test('a width-only whole-column edit works on a 50,000-row sheet', async () => {
  const before = await patch(initial, 'sheet.set_range', { range: 'A50000', values: [[1]] });
  const next = await patch(before, 'sheet.format', { range: 'A:E', columnWidth: 140 });
  const grid = JSON.parse(next.workbook.grid!);
  const tab = grid.sheets[grid.sheetOrder[1]];
  assert.deepEqual(Object.values(tab.columnData).map((column) => (column as { w: number }).w), [140, 140, 140, 140, 140]);
  assert.deepEqual(readRange(next, 'Budget', 'A50000').values, [[1]]);
});

test('Jini converts a copy of a styled saved grid without changing its tab identity or other data', async () => {
  const before = await patch(initial, 'sheet.set_range', { range: 'A1', values: [['Budget']] });
  const styled = await patch(before, 'sheet.format', { range: 'A1', style: { bold: true } });
  const { bytes } = await exportWorkbook(styled, 'xlsx');
  const codec = createNodeSheetCodec({});
  const worksheets = await codec.open({ format: 'xlsx', bytes });
  const grid = (await codec.grid({ format: 'xlsx', bytes, worksheets }))!;
  const saved = JSON.parse(grid);
  const id = saved.sheetOrder[1];
  assert.deepEqual(saved.sheets[id].cellData[0][0].custom.difmOrigin, [0, 0]);
  const keys = { layout: 'difmLayout', stylesOmitted: 'difmStylesOmitted', origin: 'difmOrigin' };
  const copy = convertSavedGrid({ grid, keys });
  const converted = JSON.parse(copy);
  assert.deepEqual(converted.sheetOrder, saved.sheetOrder);
  assert.deepEqual(converted.resources, saved.resources);
  assert.equal(converted.custom.difmFreeze, true);
  assert.equal(converted.custom.xlsxLayout, 1);
  assert.deepEqual(converted.sheets[id].cellData[0][0].custom.xlsx, [0, 0, 0]);
  assert.equal(convertSavedGrid({ grid: copy, keys }), copy);
  assert.equal(JSON.parse(grid).custom.difmLayout, true);
});
