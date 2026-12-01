import { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';
import { createScheduler } from '../dist/index.js';
import { createSqliteSchedulerStore, migrateScheduler } from '../dist/sqlite.js';

export function fakeClock({ start = '2026-12-01T08:00:00Z' } = {}) {
  let now = Date.parse(start);
  const timers = new Set();
  return {
    now: () => now,
    advance: ({ ms }) => { now += ms; },
    after: ({ ms, fire }) => {
      const timer = { at: now + ms, fire };
      timers.add(timer);
      return () => timers.delete(timer);
    },
    flush: async () => {
      for (let round = 0; round < 1000; round += 1) {
        await setImmediate();
        const ready = [...timers].filter(({ at }) => at <= now).sort((a, b) => a.at - b.at);
        if (!ready.length) return;
        for (const timer of ready) {
          if (timers.delete(timer)) timer.fire();
        }
      }
      throw new Error('Fake timer queue did not settle.');
    },
  };
}

export function harness({ run = async () => ({ summary: 'completed' }), start } = {}) {
  const db = new DatabaseSync(':memory:');
  migrateScheduler({ db });
  const store = createSqliteSchedulerStore({ db });
  const clock = fakeClock({ start });
  const errors = [];
  let sequence = 0;
  const startScheduler = () => createScheduler({ ports: {
    store, ...clock, run, newId: () => String(++sequence),
    changed: () => {}, reportError: ({ error }) => errors.push(error),
  } });
  return { db, store, clock, errors, startScheduler };
}

export function input(overrides = {}) {
  return {
    name: 'Check local data', timing: { kind: 'cron', expression: '* * * * *' },
    timezone: 'UTC', enabled: true, catchUp: true,
    job: { kind: 'model-free', handler: 'test', input: null },
    limits: { timeMs: 5000, tokens: 5, costMicros: 2 },
    ...overrides,
  };
}

export function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}
