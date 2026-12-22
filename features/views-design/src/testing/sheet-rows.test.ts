import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embeddedEdits } from '../tools/views/embedded-tools.ts';

const officeId = '11111111-1111-4111-8111-111111111111';

test('sheet.add_rows previews, skips known keys, and adds nothing when retried', async () => {
  const cells = [{ row: 0, column: 0, value: 'A-1' }];
  let revision = 1;
  const written: unknown[] = [];
  const snapshot = () => ({ kind: 'Spreadsheet', revision, pending: 0, canUndo: true,
    workbook: { worksheets: [{ name: 'Sheet1', rows: cells.length, columns: 1, cells }] } });
  const ports = { scopeForRun: () => ({ libraryChatId: 'chat' }), scopedCommand: (spec: unknown) => spec, editors: {
    officeItem: () => ({ kind: 'Spreadsheet', trashed: false }),
    open: async () => ({ block: { key: 'sheet' }, snapshot: snapshot() }),
    execute: async ({ patch }: { patch: { values: string[][] } }) => {
      written.push(patch.values);
      for (const [value] of patch.values) cells.push({ row: cells.length, column: 0, value: value! });
      revision += 1;
      return snapshot();
    },
  } };
  const command = embeddedEdits(ports as never, 'Spreadsheet')('sheet.add_rows', 'Append rows.') as unknown as {
    run(input: unknown): Promise<Record<string, unknown>>;
  };
  const call = (extra: object) => command.run({ runId: 'run', signal: new AbortController().signal,
    data: { officeId, revision: 1, keyColumn: 1, values: [['A-1'], ['B-2'], ['B-2']], ...extra } });
  const preview = await call({ preview: true });
  assert.deepEqual([preview.newRows, preview.addedRows, preview.skippedRows, written.length], [1, 0, [1, 3], 0]);
  assert.deepEqual((await call({})).addedRows, 1);
  const retry = await call({});
  assert.deepEqual([retry.addedRows, retry.skippedRows], [0, [1, 2, 3]]);
  assert.deepEqual(written, [[['B-2']]]);
  await assert.rejects(call({ values: [['']] }), /key column 1/u);
});
