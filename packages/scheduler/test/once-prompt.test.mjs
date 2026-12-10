import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, input } from './harness.mjs';

for (const manual of [false, true]) test(`one-time prompt consumes its only slot (${manual ? 'manual' : 'scheduled'})`, async () => {
  const { db, clock, errors, startScheduler } = harness();
  const scheduler = startScheduler();
  try {
    const at = clock.now() + 60_000;
    const job = { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Read the fixture.' } };
    assert.throws(() => scheduler.save({ input: input({ timing: { kind: 'once', at: clock.now() }, job }) }), /future time/);
    const { id } = scheduler.save({ input: input({ timing: { kind: 'once', at }, job }) });
    if (manual) scheduler.runNow({ id });
    else clock.advance({ ms: 60_000 });
    await clock.flush();
    const [completed] = scheduler.list();
    assert.equal(completed.enabled, false);
    assert.equal(completed.nextRunAt, null);
    assert.throws(() => scheduler.runNow({ id }), /cannot run now/);
    assert.throws(() => scheduler.pause({ id, paused: false }), /future time/);
    clock.advance({ ms: 120_000 });
    await clock.flush();
    assert.deepEqual(scheduler.history({ id, limit: 10 }).map(({ trigger, status, slotAt }) => [trigger, status, slotAt]),
      [[manual ? 'manual' : 'cron', 'succeeded', at]]);
    assert.deepEqual(errors, []);
  } finally { await scheduler.close(); db.close(); }
});
