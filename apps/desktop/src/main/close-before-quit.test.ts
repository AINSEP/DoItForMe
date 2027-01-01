import assert from 'node:assert/strict';
import { it } from 'node:test';
import { closeBeforeQuit, holdQuit, type HeldUnload } from './window.ts';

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
  assert.equal(await closeBeforeQuit(window), 'closed');
  assert.deepEqual(calls, ['close']);
});

it('reports a window that stayed open because its note could not be saved', async () => {
  assert.equal(await closeBeforeQuit(fakeWindow(false).window, { waitMs: 5 }), 'timeout');
});

it('has nothing to wait for without a window', async () => {
  assert.equal(await closeBeforeQuit(undefined), 'closed');
});

/** A window whose page answers each close as the next item says: closes, refuses to, or says nothing. */
function quitting(answers: ('close' | 'refuse' | 'silent')[], waitMs = 20) {
  let closed: (() => void) | undefined;
  let refuse: (() => void) | undefined;
  const calls: string[] = [];
  const window = {
    isDestroyed: () => false,
    once: (_name: string, listener: () => void) => { closed = listener; return window; },
    close: () => {
      calls.push('close');
      const answer = answers.shift();
      queueMicrotask(() => { if (answer === 'close') closed?.(); if (answer === 'refuse') refuse?.(); });
    },
  };
  const unload: HeldUnload = { onRefused: (listener) => { refuse = listener; return () => { refuse = undefined; }; } };
  const drain = holdQuit({ window: () => window as never, unload: () => unload, stop: (afterDrain) => { calls.push('stop'); afterDrain?.(); }, waitMs });
  const quit = async (wait = 1, afterDrain?: () => boolean) => { drain({ preventDefault: () => {} }, afterDrain); await new Promise((done) => setTimeout(done, wait)); };
  return { calls, quit };
}

it('ends the wait as soon as a save is refused, and quits when asked again', async () => {
  const { calls, quit } = quitting(['refuse', 'close'], 60_000);
  await quit();
  await quit();
  assert.deepEqual(calls, ['close', 'close', 'stop']);
});

it('holds again for a later draft that cannot be saved', async () => {
  const { calls, quit } = quitting(['refuse', 'refuse', 'close'], 60_000);
  await quit();
  await quit();
  assert.deepEqual(calls, ['close', 'close']);
  await quit();
  assert.deepEqual(calls, ['close', 'close', 'close', 'stop']);
});

it('waits out a save that never answers once, then quits', async () => {
  const { calls, quit } = quitting(['silent', 'silent']);
  await quit(40);
  assert.deepEqual(calls, ['close']);
  await quit(40);
  assert.deepEqual(calls, ['close', 'close', 'stop']);
});

it('counts silence afresh after the page has answered', async () => {
  const { calls, quit } = quitting(['silent', 'refuse', 'silent']);
  await quit(40);
  await quit();
  await quit(40);
  assert.deepEqual(calls, ['close', 'close', 'close']);
});

it('drops an update handoff when saving refuses the restart', async () => {
  const { calls, quit } = quitting(['refuse', 'close']);
  await quit(1, () => assert.fail('A later ordinary quit cannot install'));
  await quit();
  assert.deepEqual(calls, ['close', 'close', 'stop']);
});
