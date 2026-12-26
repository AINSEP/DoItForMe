import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkbookContent } from '@difm/contracts';
import { patchOwnedWorkbook } from './embedded-sheets.ts';

test('appending to a 10,000-row sheet keeps the existing cell array', async () => {
  const cells = Array.from({ length: 10_000 }, (_, row) => ({ row, column: 0, value: row }));
  const next: WorkbookContent = {
    kind: 'Spreadsheet',
    workbook: { format: 'xlsx', worksheets: [{ name: 'Data', rows: cells.length, columns: 1, cells }] },
    charts: [],
  };
  const first = cells[0];
  const result = await patchOwnedWorkbook(next, { op: 'sheet.add_rows', values: [[10_000, null]] },
    () => assert.fail('Unexpected new tab'));
  const [sheet] = result.workbook.worksheets;
  assert.equal(sheet?.cells, cells);
  assert.equal(sheet?.cells[0], first);
  assert.deepEqual(sheet?.cells.at(-1), { row: 10_000, column: 0, value: 10_000 });
  assert.deepEqual([sheet?.rows, sheet?.columns], [10_001, 2]);
});
