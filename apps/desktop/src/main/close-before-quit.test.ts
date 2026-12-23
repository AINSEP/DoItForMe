import assert from 'node:assert/strict';
import { it } from 'node:test';
import { closeBeforeQuit } from './window.ts';

function fakeWindow(closes: boolean) {
  let closed: (() => void) | undefined;
  const calls: string[] = [];
  const window = {
    isDestroyed: () => false,
    once: (_name: string, listener: () => void) => { closed = listener; return window; },
    close: () => { calls.push('close'); if (closes) queueMicrotask(() => closed?.()); },
  };
  return { window: window as never, calls };
}

it('waits for the window to save and close before quitting goes on', async () => {
  const { window, calls } = fakeWindow(true);
  assert.equal(await closeBeforeQuit(window), true);
  assert.deepEqual(calls, ['close']);
});

it('reports a window that stayed open because its note could not be saved', async () => {
  assert.equal(await closeBeforeQuit(fakeWindow(false).window, { waitMs: 5 }), false);
});

it('has nothing to wait for without a window', async () => {
  assert.equal(await closeBeforeQuit(undefined), true);
});
