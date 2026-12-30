import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createScheduler } from '../src/index.js';
import { createSqliteSchedulerStore, migrateScheduler } from '../src/sqlite.js';
import { fakeClock } from './harness.mjs';

test('a failed scheduled write rolls back its partial result and records a failed run', async (t) => {
  const db = new DatabaseSync(':memory:');
  migrateScheduler({ db });
  db.exec('CREATE TABLE fixture_results (text TEXT NOT NULL)');
  const insert = db.prepare('INSERT INTO fixture_results (text) VALUES (?)');
  const results = db.prepare('SELECT text FROM fixture_results');
  const error = new Error('Fixture could not finish writing');
  const clock = fakeClock();
  let sequence = 0;
  let fail = true;
  const scheduler = createScheduler({ ports: {
    ...clock, store: createSqliteSchedulerStore({ db }), newId: () => String(++sequence),
    changed: () => {}, reportError: () => {},
    run: async () => ({
      summary: 'Saved Cedar summary',
      commit: () => {
        insert.run('Cedar summary');
        if (fail) throw error;
      },
    }),
  } });
  t.after(async () => { await scheduler.close(); db.close(); });
  const { id } = scheduler.save({ input: {
    name: 'Write Cedar summary', timing: { kind: 'cron', expression: '* * * * *' }, timezone: 'UTC',
    enabled: true, catchUp: true, job: { kind: 'model-free', handler: 'fixture-write', input: null },
    limits: { timeMs: 5000, tokens: 0, costMicros: 0 },
  } });

  scheduler.runNow({ id });
  await scheduler.waitForRun({ id });
  await clock.flush();
  assert.deepEqual(results.all(), []);
  assert.deepEqual(scheduler.history({ id, limit: 10 }).map(({ status, summary }) => [status, summary]),
    [['failed', 'Could not save the run result.']]);
  assert.equal(scheduler.list()[0]?.lastStatus, 'failed');

  fail = false;
  scheduler.runNow({ id });
  await scheduler.waitForRun({ id });
  assert.deepEqual(results.all().map((row) => row['text']), ['Cedar summary']);
  assert.deepEqual(scheduler.history({ id, limit: 10 }).map(({ status }) => status).sort(), ['failed', 'succeeded']);
  assert.equal(scheduler.list()[0]?.lastStatus, 'succeeded');
});
