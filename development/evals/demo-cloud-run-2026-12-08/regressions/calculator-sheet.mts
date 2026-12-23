import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkbookContent } from '../../../../packages/contracts/dist/index.js';
import { patchWorkbook, readRange } from '../../../../features/views-design/src/adapters/views/embedded-sheets.ts';

const worksheet = (name: string) => ({ name, rows: 20, columns: 8, cells: [] });
const blank: WorkbookContent = { kind: 'Spreadsheet', workbook: { format: 'xlsx', worksheets: [worksheet('Sheet1')] }, charts: [] };

function payment(content: WorkbookContent) {
  const [row] = readRange(content, undefined, 'B4').values;
  const cell = row?.[0];
  assert.ok(cell !== null && typeof cell === 'object', 'B4 keeps its formula');
  return Number(cell.value);
}

test('a loan calculator sheet recalculates its payment when an input changes', async () => {
  const built = await patchWorkbook(blank, { op: 'sheet.set_range', range: 'A1', values: [
    ['Loan amount', 200000], ['Yearly rate', 0.06], ['Years', 30],
    ['Monthly payment', { formula: '=PMT(B2/12,B3*12,-B1)' }],
  ] }, worksheet);
  assert.ok(Math.abs(payment(built) - 1199.1) < 0.01);
  const changed = await patchWorkbook(built, { op: 'sheet.set_range', range: 'B1', values: [[300000]] }, worksheet);
  assert.ok(Math.abs(payment(changed) - 1798.65) < 0.01);
});
