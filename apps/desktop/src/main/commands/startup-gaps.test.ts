import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startupGaps } from './startup-gaps.ts';

test('startup reports only unavailable tools and warns once for the snapshot', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.deepEqual(startupGaps({ listUnavailableTools: () => [] }).entries, []);
  const unavailable = [{ id: 'sample.read', source: 'registry', reason: 'invalid input schema' }];
  const gaps = startupGaps({ listUnavailableTools: () => unavailable });
  assert.equal(warn.mock.callCount(), 1);
  assert.deepEqual(gaps.unavailable, unavailable);
  assert.equal(gaps.entries[0]?.toolUsed, 'sample.read');
  assert.equal(gaps.entries[0]?.gapLine, 'invalid input schema');
});
