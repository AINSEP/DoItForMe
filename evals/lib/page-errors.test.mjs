import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { failureAttempt } from './outcome.mjs';

test('a reused page keeps only bounded evidence for its current case', async () => {
  const { beginPageErrors } = await import('../run.mjs');
  const page = new EventEmitter();
  const first = beginPageErrors(page);
  for (let index = 0; index < 30; index++) page.emit('pageerror', new Error('x'.repeat(500)));
  assert.equal(first.messages.length, 20);
  assert.ok(first.messages.every((message) => message.length <= 240));
  assert.equal(first.overflow, 10);

  const second = beginPageErrors(page);
  assert.equal(page.listenerCount('pageerror'), 1);
  assert.deepEqual(second, { messages: [], overflow: 0 });
  const timeout = new Error('The selector timed out.');
  assert.equal(failureAttempt(timeout, { pageErrors: second.messages }).status, 'harness-error');
  page.emit('pageerror', new Error('Current renderer error.\nStack'));
  assert.deepEqual(second.messages, ['Current renderer error.']);
  assert.equal(failureAttempt(timeout, { pageErrors: second.messages }).status, 'fail');
});
