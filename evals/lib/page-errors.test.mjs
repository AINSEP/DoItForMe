import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { beginPageErrors, pageErrorEvidence } from './page-errors.mjs';

test('a reused page keeps only bounded evidence for its current case', () => {
  const page = new EventEmitter();
  const first = beginPageErrors(page);
  for (let index = 0; index < 30; index++) page.emit('pageerror', new Error('x'.repeat(500)));
  assert.equal(first.messages.length, 20);
  assert.ok(first.messages.every((message) => message.length <= 240));
  assert.equal(first.dropped, 10);

  const second = beginPageErrors(page);
  assert.equal(page.listenerCount('pageerror'), 1);
  assert.deepEqual(pageErrorEvidence(second), {});
  page.emit('pageerror', new Error('Current renderer error.\n    at token sk-ant-api03-abcdefghijklmnopqrstuvwxyz'));
  assert.deepEqual(pageErrorEvidence(second), { pageErrors: ['Current renderer error.'] });
  assert.deepEqual(pageErrorEvidence(first).pageErrorsDropped, 10);
  assert.deepEqual(pageErrorEvidence(undefined), {});
});
