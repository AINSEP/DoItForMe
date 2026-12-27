import assert from 'node:assert/strict';
import { test } from 'node:test';
import { displayInput } from './tool-row-summary.ts';

test('a tool row redacts only the items it shows', () => {
  let read = 0;
  const item = (n: number) => ({ get title() { read++; return 'Row ' + n; }, password: 'plain-words' });
  const shown = displayInput({ rows: Array.from({ length: 500 }, (_, n) => item(n)) }) as { rows: unknown[] };
  assert.ok(read <= 20, `${read} items read`);
  assert.deepEqual(shown.rows[0], { title: 'Row 0', password: '[REDACTED:credential]' });
  assert.equal(shown.rows.at(-1), '… 480 more');
});
