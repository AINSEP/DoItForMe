import assert from 'node:assert/strict';
import test from 'node:test';
import { computerBusyMessage, createComputerRunLock } from './run-lock.ts';

test('a second run is refused until the first run ends', () => {
  const lock = createComputerRunLock();
  lock.claim('first');
  lock.claim('first');
  assert.throws(() => lock.claim('second'), { message: computerBusyMessage });
  assert.throws(() => lock.claim(undefined), { message: computerBusyMessage });
  lock.release('second');
  assert.throws(() => lock.claim('second'), { message: computerBusyMessage });
  lock.release('first');
  lock.claim('second');
});

test('a caller without a run never holds control, and stopping the session frees it', () => {
  const lock = createComputerRunLock();
  lock.claim(undefined);
  lock.claim('first');
  lock.reset();
  lock.claim('second');
});
