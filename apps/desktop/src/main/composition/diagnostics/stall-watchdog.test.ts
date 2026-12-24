import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMainStallWatchdog, trackMainOperation } from './stall-watchdog.ts';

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

test('an unattributed stall names the operation that was running, and nothing once it is over', async () => {
  let time = 0;
  const seen: unknown[] = [];
  const watchdog = createMainStallWatchdog((stall) => seen.push(stall), () => time);
  const stall = () => { time += 226; watchdog.sample(); };
  let finish!: () => void;
  const work = trackMainOperation('ipc.chat.history', () => new Promise<void>((resolve) => { finish = resolve; }));
  stall();
  stall();
  finish();
  await work;
  stall();
  stall();
  const named = { operation: 'main.event_loop', durationMs: 201, tool: 'ipc.chat.history' };
  assert.deepEqual(seen, [named, named, named, { operation: 'main.event_loop', durationMs: 201 }]);
});
