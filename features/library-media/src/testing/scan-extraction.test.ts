import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maxExtractRows, maxExtractValue, type OcrPage, type OcrWord, type ScanColumn } from '@difm/contracts';
import { extractFields } from '../core/scan/fields.js';
import { extractTable } from '../core/scan/table.js';

function line(top: number, ...columns: [text: string, left: number, right: number][]): OcrWord[] {
  return columns.map(([text, left, right]) => ({ text, left, right, top, bottom: top + 0.018 }));
}

function page(number: number, ...lines: OcrWord[][]): OcrPage {
  return { page: number, engine: 'local', text: '', lines: lines.map((words) => ({ text: '', words })) };
}

const headings = line(0.10, ['Item', 0.10, 0.17], ['Billed', 0.64, 0.72], ['amount', 0.73, 0.83]);
const columns: ScanColumn[] = [{ name: 'Charge', type: 'number', labels: ['Billed amount'] }, { name: 'Item', type: 'text' }];

test('table extraction keeps schema order and sources across continuation pages and stops before totals', () => {
  const first = page(2, headings, line(0.20, ['Paper', 0.10, 0.19], ['12.50', 0.64, 0.71]),
    line(0.25, ['No price', 0.10, 0.22]), line(0.30, ['Subtotal', 0.10, 0.19], ['12.50', 0.64, 0.71]));
  const second = page(3, line(0.15, ['Envelopes', 0.10, 0.25], ['8.00', 0.64, 0.71]),
    line(0.20, ['Subtotal', 0.10, 0.19], ['8.00', 0.64, 0.71]));
  const result = extractTable({ pages: [first, second], schema: { columns, stopLabels: ['Subtotal'] } });
  assert.deepEqual(result.columns, columns);
  assert.deepEqual(result.rows.map((row) => row.map(({ raw, source }) => [raw, source?.page, source?.left])), [
    [['12.50', 2, 0.64], ['Paper', 2, 0.10]], [['8.00', 3, 0.64], ['Envelopes', 3, 0.10]],
  ]);
});

test('inferred headings combine nearby words and reject text with no two-column row', () => {
  const source = page(1, headings, line(0.20, ['Paper', 0.10, 0.19], ['12.50', 0.64, 0.71]));
  const result = extractTable({ pages: [source], schema: {} });
  assert.deepEqual(result.columns, [{ name: 'Item', type: 'text' }, { name: 'Billed amount', type: 'text' }]);
  assert.deepEqual(result.rows[0]?.map(({ raw }) => raw), ['Paper', '12.50']);

  const textOnly = page(1, line(0.1, ['Heading', 0.1, 0.2]), line(0.2, ['Paragraph', 0.1, 0.21]));
  assert.throws(() => extractTable({ pages: [textOnly], schema: {} }), /No table rows found/u);
  assert.throws(() => extractTable({ pages: [source], schema: { columns: [
    { name: 'Item', type: 'text' }, { name: 'Alias', type: 'text', labels: ['Item'] },
  ] } }), /No table rows found/u);
});

test('table extraction refuses to silently truncate rows beyond the review limit', () => {
  const rows = Array.from({ length: 25 }, (_, index) =>
    line(0.16 + index * 0.025, ['Paper', 0.10, 0.19], ['12.50', 0.64, 0.71]));
  const pages = Array.from({ length: 4 }, (_, index) => page(index + 1, headings, ...rows));
  assert.equal(extractTable({ pages, schema: { columns } }).rows.length, maxExtractRows);
  const overflow = page(5, headings, line(0.20, ['Ink', 0.10, 0.19], ['8.00', 0.64, 0.71]));
  assert.throws(() => extractTable({ pages: [...pages, overflow], schema: { columns } }), /Found more than 100 rows/u);
});

test('field extraction keeps inline, neighboring and wrapped values with their source page', () => {
  const note = 'x'.repeat(maxExtractValue + 3);
  const source = page(4,
    line(0.05, ['Invoice', 0.10, 0.18]),
    line(0.13, ['Ref: R42', 0.10, 0.21], ['Amount', 0.60, 0.72], ['12.50', 0.76, 0.84]),
    line(0.30, ['Memo', 0.10, 0.18]), line(0.33, [note, 0.11, 0.80]),
    line(0.71, ['Date', 0.10, 0.18]));
  const result = extractFields({ pages: [source, page(5, line(0.05, ['Unrelated', 0.10, 0.25]))], schema: { fields: [
    { name: 'Heading', type: 'text', locate: 'firstLine' }, { name: 'Reference', type: 'text', labels: ['Ref'] },
    { name: 'Amount', type: 'number' }, { name: 'Memo', type: 'text' }, { name: 'Date', type: 'date' },
  ] } });
  assert.deepEqual(result.rows[0]?.map(({ raw, source, truncated }) => [raw, source?.page, truncated]), [
    ['Invoice', 4, undefined], ['R42', 4, undefined], ['12.50', 4, undefined],
    [note.slice(0, maxExtractValue), 4, true], ['', undefined, undefined],
  ]);
  assert.deepEqual(result.columns[0], { name: 'Heading', type: 'text' });
});
