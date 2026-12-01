import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferred, harness, input } from './harness.mjs';

test('changing a timezone replaces the pending UTC instant', async () => {
  const { db, startScheduler } = harness();
  const scheduler = startScheduler();
  const first = scheduler.save({ input: input({ timing: { kind: 'weekdays', time: '08:00' }, timezone: 'America/Los_Angeles' }) });
  const replaced = scheduler.save({ id: first.id, input: { ...first, timezone: 'Europe/London' } });
  assert.equal(first.nextRunAt, Date.parse('2026-12-01T16:00Z'));
  assert.equal(replaced.nextRunAt, Date.parse('2026-12-02T08:00Z'));
  await scheduler.close();
  db.close();
});

test('launch runs one missed occurrence or records a skip according to policy', async () => {
  const { db, clock, errors, startScheduler } = harness();
  const first = startScheduler();
  const catchUp = first.save({ input: input() });
  const skip = first.save({ input: input({ catchUp: false }) });
  await first.close();
  clock.advance({ ms: 4 * 60 * 60_000 });
  const reopened = startScheduler();
  await clock.flush();
  assert.deepEqual(reopened.history({ id: catchUp.id, limit: 10 }).map(({ trigger, status }) => [trigger, status]), [['catch-up', 'succeeded']]);
  assert.deepEqual(reopened.history({ id: skip.id, limit: 10 }).map(({ trigger, status }) => [trigger, status]), [['catch-up', 'skipped']]);
  assert.ok(reopened.list().every(({ nextRunAt }) => nextRunAt > clock.now()));
  assert.deepEqual(errors, []);
  await reopened.close();
  db.close();
});

test('a slow run fences manual and scheduled overlap', async () => {
  const gate = deferred();
  let starts = 0;
  const { db, clock, startScheduler } = harness({ run: async () => { starts += 1; await gate.promise; return { summary: 'done' }; } });
  const scheduler = startScheduler();
  const { id } = scheduler.save({ input: input({ limits: { timeMs: 240_000, tokens: 0, costMicros: 0 } }) });
  scheduler.runNow({ id });
  await clock.flush();
  clock.advance({ ms: 3 * 60_000 });
  await clock.flush();
  assert.throws(() => scheduler.runNow({ id }), /already running/);
  assert.equal(starts, 1);
  gate.resolve();
  await clock.flush();
  assert.deepEqual(scheduler.history({ id, limit: 10 }).map(({ status }) => status), ['skipped', 'succeeded']);
  assert.equal(starts, 1);
  await scheduler.close();
  db.close();
});

test('1,000 schedules due in one minute settle once with at most four active workers', async () => {
  let active = 0;
  let peak = 0;
  const { db, clock, errors, startScheduler } = harness({ run: async () => {
    active += 1;
    peak = Math.max(peak, active);
    await Promise.resolve();
    active -= 1;
    return { summary: 'done' };
  } });
  const scheduler = startScheduler();
  for (let i = 0; i < 1000; i += 1) scheduler.save({ input: input({ name: `Schedule ${i}` }) });
  clock.advance({ ms: 60_000 });
  await clock.flush();
  const history = scheduler.history({ limit: 1100 });
  assert.equal(history.length, 1000);
  assert.equal(new Set(history.map(({ scheduleId }) => scheduleId)).size, 1000);
  assert.equal(peak, 4);
  assert.ok(history.every(({ status }) => status === 'succeeded'));
  assert.deepEqual(errors, []);
  await scheduler.close();
  db.close();
});

test('pausing discards the pending slot and resuming starts with a fresh slot', async () => {
  const { db, clock, startScheduler } = harness();
  const scheduler = startScheduler();
  const { id } = scheduler.save({ input: input() });
  assert.equal(scheduler.pause({ id, paused: true }).nextRunAt, null);
  clock.advance({ ms: 180_000 });
  await clock.flush();
  assert.deepEqual(scheduler.history({ id, limit: 10 }), []);
  assert.equal(scheduler.pause({ id, paused: false }).nextRunAt, clock.now() + 60_000);
  clock.advance({ ms: 60_000 });
  await clock.flush();
  assert.equal(scheduler.history({ id, limit: 10 })[0].status, 'succeeded');
  await scheduler.close();
  db.close();
});

test('deleting during a run aborts it and keeps the history record', async () => {
  let observed;
  const { db, clock, startScheduler } = harness({ run: async ({ context }) => {
    observed = context.signal;
    await new Promise((resolve) => observed.addEventListener('abort', resolve, { once: true }));
    context.check();
    return { summary: 'unreachable' };
  } });
  const scheduler = startScheduler();
  const { id } = scheduler.save({ input: input() });
  scheduler.runNow({ id });
  await clock.flush();
  scheduler.remove({ id });
  await clock.flush();
  assert.equal(observed.aborted, true);
  assert.deepEqual(scheduler.list(), []);
  assert.equal(scheduler.history({ id, limit: 10 })[0].status, 'interrupted');
  await scheduler.close();
  db.close();
});

function runaway({ field, charges = [], expectedUsage, message }) {
  return async () => {
    let observed;
    const { db, clock, startScheduler } = harness({ run: async ({ context }) => {
      observed = context.signal;
      for (const charge of charges) context.reserve(charge);
      await new Promise((resolve) => observed.addEventListener('abort', resolve, { once: true }));
      context.check();
      return { summary: 'unreachable' };
    } });
    const scheduler = startScheduler();
    const { id } = scheduler.save({ input: input() });
    scheduler.runNow({ id });
    await clock.flush();
    if (field === 'time') clock.advance({ ms: 5000 });
    await clock.flush();
    const latest = scheduler.history({ id, limit: 10 })[0];
    assert.equal(latest.status, 'limited');
    assert.match(latest.summary, message);
    assert.equal(observed.aborted, true);
    assert.deepEqual(latest.usage, expectedUsage);
    await scheduler.close();
    db.close();
  };
}

test('time bound aborts a runaway job', runaway({ field: 'time', message: /time limit/i,
  expectedUsage: { tokens: 0, costMicros: 0 } }));
test('token bound refuses work before dispatch', runaway({ message: /token limit/i,
  charges: [{ tokens: 3, costMicros: 0 }, { tokens: 3, costMicros: 0 }],
  expectedUsage: { tokens: 3, costMicros: 0 } }));
test('cost bound refuses work before dispatch', runaway({ message: /cost limit/i,
  charges: [{ tokens: 1, costMicros: 2 }, { tokens: 1, costMicros: 1 }],
  expectedUsage: { tokens: 1, costMicros: 2 } }));

test('restart interrupts durable in-flight runs and never replays their occurrence', async () => {
  const { db, store, clock, startScheduler } = harness();
  const scheduler = startScheduler();
  const schedule = scheduler.save({ input: input() });
  await scheduler.close();
  const slotAt = schedule.nextRunAt;
  store.atomic({ work: () => {
    store.put({ schedule: { ...schedule, nextRunAt: slotAt + 60_000 } });
    store.begin({ scheduleName: schedule.name, run: {
      id: 'abandoned', scheduleId: schedule.id, trigger: 'cron', slotAt,
      startedAt: slotAt, finishedAt: null, status: 'running', summary: '', usage: { tokens: 0, costMicros: 0 }, entries: [],
    } });
  } });
  clock.advance({ ms: 75_000 });
  const restarted = startScheduler();
  await clock.flush();
  assert.deepEqual(restarted.history({ id: schedule.id, limit: 10 }).map(({ id, status }) => [id, status]), [['abandoned', 'interrupted']]);
  clock.advance({ ms: 45_000 });
  await clock.flush();
  assert.deepEqual(restarted.history({ id: schedule.id, limit: 10 }).map(({ slotAt, status }) => [slotAt, status]), [
    [slotAt + 60_000, 'succeeded'], [slotAt, 'interrupted'],
  ]);
  await restarted.close();
  db.close();
});
