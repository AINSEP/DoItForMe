import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStallWatchdog } from './stall-watchdog.ts';

test('reports synchronous blocks strictly over 200 ms without counting a nested block twice', () => {
  let time = 0;
  const seen: unknown[] = [];
  const watchdog = createStallWatchdog((stall) => seen.push(stall), () => time);
  watchdog.measure('ipc.chat.start', () => { time += 200; });
  time += 25;
  watchdog.sample();
  watchdog.measure('ipc.chat.start', () => {
    watchdog.measure('chat.prepare', () => { time += 201; });
  });
  time += 25;
  watchdog.sample();
  time += 226;
  watchdog.sample();
  assert.deepEqual(seen, [
    { operation: 'chat.prepare', durationMs: 201 },
    { operation: 'main.event_loop', durationMs: 201 },
  ]);
});
