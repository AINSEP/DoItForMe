import assert from 'node:assert/strict';
import { it } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import type { SheetCell } from '@difm/sheets';
import { createNodeSheetCodec, writeSheetRows } from '@difm/sheets/node';

it('writes extracted rows with date formatting, numbers, booleans and empty cells', async () => {
  const date = new Date('2031-03-01T14:30:00Z');
  const bytes = await writeSheetRows({ columns: ['Date', 'Number', 'Ready', 'Note'], rows: [[date, 7, true, null]] });
  const styles = unzipSync(bytes)['xl/styles.xml'];
  assert.ok(styles);
  assert.match(strFromU8(styles), /formatCode="yyyy-mm-dd"/u);
  const [sheet] = await createNodeSheetCodec({}).open({ bytes, format: 'xlsx' });
  assert.ok(sheet);
  assert.deepEqual({ name: sheet.name, rows: sheet.rows, columns: sheet.columns }, { name: 'Extracted data', rows: 2, columns: 4 });
  assert.deepEqual(sheet.cells.map(({ row, column, value }) => [row, column, value]), [
    [0, 0, 'Date'], [0, 1, 'Number'], [0, 2, 'Ready'], [0, 3, 'Note'],
    [1, 0, date.toISOString()], [1, 1, 7], [1, 2, true],
  ]);
});

it('rejects an extracted row with a missing cell', async () => {
  await assert.rejects(writeSheetRows({ columns: ['A', 'B'], rows: [[1]] }), {
    message: 'Every row must match the column count.',
  });
});

it('rejects an extracted cell past the workbook character limit', async () => {
  await assert.rejects(writeSheetRows({ columns: ['A'], rows: [['x'.repeat(32_768)]] }), {
    message: 'A workbook cell is too long.',
  });
});

it('rejects the uncompressed UTF-8 row payload past the workbook byte limit', async () => {
  const text = 'é'.repeat(32_000);
  await assert.rejects(writeSheetRows({ columns: ['A'], rows: Array.from({ length: 197 }, () => [text]) }), {
    message: 'The rows exceed the workbook size limit.',
  });
});

it('round-trips compressible extracted rows that fit the workbook byte limits', async () => {
  const repeated = '<'.repeat(31_000);
  const rows = Array.from({ length: 120 }, (_, index) => [repeated + index]);
  const bytes = await writeSheetRows({ columns: ['Text'], rows });
  const [sheet] = await createNodeSheetCodec({}).open({ bytes, format: 'xlsx' });
  assert.ok(sheet);
  assert.deepEqual(sheet.cells.map(({ value }) => value), ['Text', ...rows.flat()]);
});

it('keeps the host event loop responsive while opening a large XLSX workbook', async () => {
  const columns = Array.from({ length: 20 }, (_, column) => `Column ${column}`);
  const rows = Array.from({ length: 9_000 }, (_, row) => columns.map((_, column) => row * columns.length + column));
  const bytes = Buffer.from(await writeSheetRows({ columns, rows }));
  const codec = createNodeSheetCodec({});
  let previous = performance.now();
  let peakGap = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    peakGap = Math.max(peakGap, now - previous);
    previous = now;
  }, 5);
  try {
    const [sheet] = await codec.open({ bytes, format: 'xlsx' });
    assert.equal(sheet?.cells.length, 180_020);
    for (const index of [8191, 8192, 180_019]) {
      const cell: SheetCell = sheet.cells[index]!;
      assert.deepEqual([cell.row, cell.column, cell.value], [Math.floor(index / 20), index % 20, index - 20]);
    }
    // Let a delayed tick run even if the load resolved before its callback.
    await new Promise<void>((resolve) => { setTimeout(resolve, 5); });
    // Allow for runner scheduling delays while still catching a same-thread workbook parse.
    assert.ok(peakGap < 425, `Peak event-loop gap was ${peakGap.toFixed(1)} ms`);
  } finally {
    clearInterval(timer);
  }
});

it('opens five concurrent XLSX workbooks through the worker capacity queue', async () => {
  const bytes = await writeSheetRows({ columns: ['Name'], rows: [['Synthetic workbook']] });
  const codec = createNodeSheetCodec({});
  const opened = await Promise.all(Array.from({ length: 5 }, () => codec.open({ bytes, format: 'xlsx' })));
  assert.deepEqual(opened.map(([sheet]) => sheet?.cells.map(({ value }) => value)),
    Array.from({ length: 5 }, () => ['Name', 'Synthetic workbook']));
});
