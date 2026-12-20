import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createSheets } from '@difm/sheets';
import { createDuckDbAnalysis, createNodeSheetCodec } from '@difm/sheets/node';

type Query = Parameters<ReturnType<typeof createDuckDbAnalysis>['query']>[0];

function query(sql: string, limit = 100, overrides: Partial<Query> = {}) {
  return createDuckDbAnalysis({}).query({
    sql, limit, signal: new AbortController().signal,
    table: { columns: [{ name: 'label', type: 'VARCHAR' }], rows: [['first'], ['second']] },
    ...overrides,
  });
}

it('returns complete typed rows and gives duplicate columns distinct names', async () => {
  const result = await query('SELECT label, label, TRUE AS ready, 42::BIGINT AS count FROM sheet LIMIT 1', 1);
  assert.deepEqual(result.columns.slice(2), ['ready', 'count']);
  assert.equal(new Set(result.columns).size, 4);
  assert.deepEqual(result.rows, [['first', 'first', true, 42]]);
  assert.equal(result.truncated, false);
});

it('marks a query truncated when more rows exist beyond the requested limit', async () => {
  assert.deepEqual(await query('SELECT label FROM sheet ORDER BY label', 1), {
    columns: ['label'], rows: [['first']], truncated: true,
  });
});

it('keeps earlier rows when a later cell exceeds the string limit', async () => {
  assert.deepEqual(await query("SELECT CASE WHEN label = 'first' THEN label ELSE repeat('x', 32768) END AS label FROM sheet ORDER BY sheet.label"), {
    columns: ['label'], rows: [['first']], truncated: true,
  });
});

it('counts UTF-8 bytes across rows when enforcing the response budget', async () => {
  const text = 'é'.repeat(20_000);
  const result = await query("SELECT repeat('é', 20000) AS label FROM range(251)", 251);
  assert.deepEqual(result.columns, ['label']);
  assert.equal(result.truncated, true);
  assert.equal(result.rows.length, 249);
  assert.deepEqual(result.rows.at(-1), [text]);
});

it('rejects result sets with more than 256 columns', async () => {
  const columns = Array.from({ length: 257 }, (_, index) => `1 AS col${index}`);
  await assert.rejects(query(`SELECT ${columns.join(', ')}`), { message: 'Select up to 256 result columns.' });
});

it('interactive queries include rows and bytes beyond the former preview caps', async () => {
  const sheets = createSheets({ analysis: createDuckDbAnalysis({}), codec: createNodeSheetCodec({}) });
  const result = await sheets.query({
    format: 'csv', bytes: Buffer.from('value\n1\n'), signal: new AbortController().signal,
    sql: "SELECT range AS id, repeat('x', 1100) AS value FROM range(101) ORDER BY range",
  });
  assert.equal(result.truncated, false);
  assert.equal(result.rows.length, 101);
  assert.deepEqual(result.rows.at(-1), [100, 'x'.repeat(1100)]);
});

it('rejects a cancelled query with the caller’s reason', async () => {
  const reason = new Error('Workbook closed');
  await assert.rejects(query('SELECT * FROM sheet', 100, { signal: AbortSignal.abort(reason) }), (error) => error === reason);
});

it('a saved query includes rows beyond the former 1,000-row cap', async () => {
  const sheets = createSheets({ analysis: createDuckDbAnalysis({}), codec: createNodeSheetCodec({}) });
  const result = await sheets.query({
    format: 'csv', bytes: Buffer.from('value\n1\n'), signal: new AbortController().signal,
    sql: "SELECT range AS id, repeat('x', 1100) AS value FROM range(1001) ORDER BY range",
  }, { save: true });
  assert.equal(result.truncated, false);
  assert.equal(result.rows.length, 1001);
  assert.deepEqual(result.rows.at(-1), [1000, 'x'.repeat(1100)]);
});
