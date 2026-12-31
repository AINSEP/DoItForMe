import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareWhenAllowed, readinessFor, whenReady } from '../react/audio/voice-readiness.js';

const gestureNeeded = () => Object.assign(new Error('needs a click'), { name: 'NotAllowedError' });
const tick = () => new Promise((done) => setTimeout(done, 0));
function recorder() {
  const calls: string[] = [];
  const capture = {
    async start() { calls.push('start'); },
    async stopAndTranscribe() { return ''; },
    cancel() { calls.push('cancel'); },
  };
  return { calls, capture };
}

test('a download the browser refuses before any click is tried again on the first click', async () => {
  let clicked = false;
  const readiness = readinessFor(async () => { if (!clicked) throw gestureNeeded(); });
  const target = new EventTarget();
  const stop = prepareWhenAllowed(readiness, target);
  await tick();
  assert.equal(readiness.get().phase, 'waiting');
  clicked = true;
  target.dispatchEvent(new Event('pointerdown'));
  await tick();
  assert.equal(readiness.get().phase, 'ready');
  stop();
});

test('a hold before speech is ready records once it is', async () => {
  const installed = Promise.withResolvers<void>();
  const readiness = readinessFor(() => installed.promise);
  const { calls, capture } = recorder();
  const starting = whenReady(capture, readiness).start();
  assert.deepEqual([readiness.get().phase, readiness.get().asked, calls.length], ['preparing', true, 0]);
  installed.resolve();
  await starting;
  assert.deepEqual([readiness.get().phase, readiness.get().asked, calls], ['ready', false, ['start']]);
});

test('letting go before speech is ready never starts the microphone', async () => {
  const installed = Promise.withResolvers<void>();
  const readiness = readinessFor(() => installed.promise);
  const { calls, capture } = recorder();
  const held = whenReady(capture, readiness);
  const starting = held.start();
  held.cancel();
  installed.resolve();
  await starting;
  assert.deepEqual([calls, readiness.get().asked], [['cancel'], true]);
});

test('a failed download keeps its real reason and can be retried', async () => {
  let online = false;
  const readiness = readinessFor(async () => { if (!online) throw new Error('The download failed.'); });
  await assert.rejects(whenReady(recorder().capture, readiness).start(), /The download failed\./u);
  assert.equal(readiness.get().phase, 'failed');
  online = true;
  assert.equal((await readiness.request()).phase, 'ready');
});
