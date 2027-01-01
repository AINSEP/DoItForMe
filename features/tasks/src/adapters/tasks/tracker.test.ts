import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTracker } from '../../../../../plugins/agent/apply-to-jobs/tracker-parser.mjs';

test('keeps uncertain tracker submissions in the inbox', () => {
  const { rows } = parseTracker({ markdown: [
    '| Company | Role | Status |',
    '| --- | --- | --- |',
    '| Sample Company | Analyst | **Submitted**. Reference CF-001. |',
    '| Sample Company | Designer | Filled earlier, likely submitted. |',
    '| Sample Company | Coordinator | Submitted (unverified) |',
    '| Sample Company | Engineer | Not ready to submit. |',
    '| Sample Company | Editor | Skipped because the role is part-time. |',
  ].join('\n') });
  assert.deepEqual(rows.map(({ input }) => input.status), ['submitted', 'waiting-on-you', 'waiting-on-you', 'waiting-on-you', 'skipped']);
  assert.equal(rows[0]?.input.evidence, 'Markdown tracker: Submitted. Reference CF-001.');
  assert.equal(rows[1]?.input.evidence, undefined);
  assert.equal(rows[4]?.input.reason, 'Skipped because the role is part-time.');
});

import { parseTodoTracker } from './tracker.ts';
import { todoTable, mapTodoRow } from '../../core/todo-import.ts';

test('both To-do import paths preserve priority, completion and status context', () => {
  const header = ['Title', 'Priority', 'Done', 'Status', 'Reason', 'Evidence'];
  const records = [['Pack', 'High', 'yes', '', '', ''], ['File', '', '', 'submitted', 'Filed', 'Receipt']];
  const screen = parseTodoTracker({ rows: [header, ...records] });
  const chat = todoTable(header, records).rows.map(mapTodoRow);
  for (const rows of [screen.rows, chat]) {
    assert.deepEqual(rows.map(({ input }) => [input?.fields?.priority, input?.status, input?.reason, input?.evidence]),
      [['high', 'done', undefined, undefined], [undefined, 'submitted', 'Filed', 'Receipt']]);
  }
});
