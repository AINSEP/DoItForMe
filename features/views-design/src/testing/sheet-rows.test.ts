import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sheetTools } from '../tools/views/spreadsheet-tools.ts';
import { recordedInverse } from '@difm/commands';

const officeId = '11111111-1111-4111-8111-111111111111';

test('sheet.add_rows previews, skips known keys, and adds nothing when retried', async () => {
  const cells = [{ row: 0, column: 0, value: 'A-1' }, { row: 0, column: 1, value: 'Jan' }];
  let revision = 1;
  let rowCount = 1;
  const written: unknown[] = [];
  const snapshot = () => ({ kind: 'Spreadsheet', revision, pending: 0, canUndo: true,
    workbook: { worksheets: [{ name: 'Sheet1', rows: rowCount, columns: 2, cells }] } });
  const ports = { scopeForRun: () => ({ libraryChatId: 'chat' }), scopedCommand: (spec: unknown) => spec, editors: {
    officeItem: () => ({ kind: 'Spreadsheet', trashed: false }),
    open: async () => ({ block: { key: 'sheet' }, snapshot: snapshot() }),
    execute: async ({ patch, revision: expected }: { revision: number; patch: { values: string[][] } }) => {
      assert.equal(expected, revision, 'stale write');
      written.push(patch.values);
      for (const values of patch.values) {
        cells.push(...values.map((value, column) => ({ row: rowCount, column, value })));
        rowCount += 1;
      }
      revision += 1;
      return snapshot();
    },
  } };
  const command = sheetTools(ports as never).find(({ id }) => id === 'sheet.add_rows') as unknown as {
    run(input: unknown): Promise<Record<string, unknown>>;
  };
  const call = (extra: object) => command.run({ runId: 'run', signal: new AbortController().signal,
    data: { officeId, revision: 1, keyColumns: [1, 2], values: [['A-1', 'Jan'], ['A-1', 'Feb'], ['A-1', 'Feb']], ...extra } });
  const preview = await call({ preview: true });
  assert.deepEqual([preview.newRows, preview.addedRows, preview.skippedRows, written.length], [1, 0, [1, 3], 0]);
  assert.deepEqual(await call({ preview: true, keyColumns: undefined }), { id: officeId, officeId, revision: 1, addedRows: 0, newRows: 3, skippedRows: [] });
  assert.equal(written.length, 0);
  const applied = await call({});
  assert.deepEqual(applied.addedRows, 1);
  assert.ok(recordedInverse()(undefined, applied));
  await assert.rejects(call({ values: [['A-2', 'Jan']] }), /stale write/u);
  const retry = await call({});
  assert.deepEqual([retry.addedRows, retry.skippedRows], [0, [1, 2, 3]]);
  assert.deepEqual(written, [[['A-1', 'Feb']]]);
  await assert.rejects(call({ values: [['A-1', '']] }), /key column 2/u);
});
