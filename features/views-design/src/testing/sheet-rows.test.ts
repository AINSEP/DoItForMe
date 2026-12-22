import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embeddedEdits } from '../tools/views/embedded-tools.ts';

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
    execute: async ({ patch }: { patch: { values: string[][] } }) => {
      written.push(patch.values);
      for (const values of patch.values) {
        cells.push(...values.map((value, column) => ({ row: rowCount, column, value })));
        rowCount += 1;
      }
      revision += 1;
      return snapshot();
    },
  } };
  const command = embeddedEdits(ports as never, 'Spreadsheet')('sheet.add_rows', 'Append rows.') as unknown as {
    run(input: unknown): Promise<Record<string, unknown>>;
  };
  const call = (extra: object) => command.run({ runId: 'run', signal: new AbortController().signal,
    data: { officeId, revision: 1, keyColumns: [1, 2], values: [['A-1', 'Jan'], ['A-1', 'Feb'], ['A-1', 'Feb']], ...extra } });
  const preview = await call({ preview: true });
  assert.deepEqual([preview.newRows, preview.addedRows, preview.skippedRows, written.length], [1, 0, [1, 3], 0]);
  assert.deepEqual((await call({})).addedRows, 1);
  const retry = await call({});
  assert.deepEqual([retry.addedRows, retry.skippedRows], [0, [1, 2, 3]]);
  assert.deepEqual(written, [[['A-1', 'Feb']]]);
  await assert.rejects(call({ values: [['A-1', '']] }), /key column 2/u);
});
