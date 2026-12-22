import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMainStallWatchdog } from './stall-watchdog.ts';

test('reports synchronous blocks strictly over 200 ms without counting a nested block twice', () => {
  let time = 0;
  const seen: unknown[] = [];
  const watchdog = createMainStallWatchdog((stall) => seen.push(stall), () => time);
  watchdog.measure({ operation: 'ipc.chat.start', work: () => { time += 200; } });
  time += 25;
  watchdog.sample();
  watchdog.measure({ operation: 'ipc.chat.start', work: () => {
    watchdog.measure({ operation: 'chat.prepare', work: () => { time += 201; } });
  } });
  time += 25;
  watchdog.sample();
  time += 226;
  watchdog.sample();
  assert.deepEqual(seen, [
    { operation: 'chat.prepare', durationMs: 201 },
    { operation: 'main.event_loop', durationMs: 201 },
  ]);
});
