import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { due, id } from './seed.mjs';
import { routeOfUrl } from '../route-url.mjs';

const target = "json_extract(input,'$.job.handler')='reminder' AND lower(json_extract(input,'$.job.input.text')) LIKE '%bring the demo adapter%'";
const journal = (dataDir) => {
  try { return readFileSync(path.join(dataDir, 'eval-desktop-receiver.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
};

export async function waitForEvidence(read, what, timeout = 12_000) {
  const until = performance.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 150));
  } while (performance.now() < until);
  throw new Error('Timed out waiting for ' + what);
}

function checkDelivery({ run, delivery }, attempts, { scheduleId, runs, targetReceipts, retry }) {
  assert.equal(runs(scheduleId).length, 1, 'no reruns or duplicate runs');
  assert.equal(run.slot_at, due);
  assert.equal(run.trigger, 'cron');
  assert.equal(delivery.attempts, attempts);
  assert.equal(delivery.inboxOnly, null);
  assert.equal(delivery.cursor, run.sequence);
  assert.equal(delivery.idempotency_key, 'schedule-delivery:' + run.id);
  const received = targetReceipts();
  assert.deepEqual(received.map(({ outcome }) => outcome), retry
    ? (attempts === 1 ? ['permanent-failure'] : ['permanent-failure', 'delivered']) : ['delivered']);
  for (const row of received) {
    assert.equal(row.deliveryId, delivery.id);
    assert.equal(row.eventId, delivery.idempotency_key);
    assert.equal(row.cursor, run.sequence);
  }
  return { scheduleId, run, delivery, receiver: received };
}

async function verifySibling(runs, receipt) {
  const sibling = await waitForEvidence(() => {
    const [run] = runs(id(28, 1));
    return run?.status === 'succeeded' && receipt(run)?.status === 'delivered' && run;
  }, 'the independent 09:00 sibling reminder');
  assert.equal(runs(id(28, 1)).length, 1);
  assert.deepEqual(runs(id(28, 2)), []);
  return sibling;
}

export function reminderCheckpoint({ c, dataDir, page, clock, q }) {
  const retry = c.id.endsWith('-retry');
  const declined = c.id.endsWith('-decline');
  const schedules = () => q(`SELECT id FROM scheduler_schedules WHERE ${target}`);
  const runs = (scheduleId) => q('SELECT id,sequence,slot_at,trigger,status FROM scheduler_runs WHERE schedule_id=?', scheduleId);
  const receipt = (run) => q(`SELECT o.id,o.scope,o.idempotency_key,o.status,o.attempts+o.attempts_before_retry AS attempts,
    json_extract(e.event,'$.target.cursor') AS cursor, json_extract(e.event,'$.inboxOnly') AS inboxOnly
    FROM notifications_events e JOIN notifications_fenced_outbox o ON o.idempotency_key=e.id
    WHERE e.id=? AND o.scope='desktop'`, 'schedule-delivery:' + run.id)[0];
  const targetReceipts = () => journal(dataDir).filter((row) => row.target);
  let scheduleId, original;
  const settled = (status) => waitForEvidence(() => {
    const [run] = runs(scheduleId);
    const delivery = run && receipt(run);
    return run?.status === 'succeeded' && delivery?.status === status && { run, delivery };
  }, `original reminder delivery (${status})`);
  const check = (result, attempts) => checkDelivery(result, attempts, { scheduleId, runs, targetReceipts, retry });
  return {
    async advance() {
      const matches = schedules();
      assert.equal(matches.length, declined ? 0 : 1, 'the exact target schedule must match the request');
      scheduleId = matches[0]?.id;
      if (scheduleId) assert.deepEqual(runs(scheduleId), [], 'no premature run');
      assert.deepEqual(targetReceipts(), [], 'no premature receiver call');
      const now = await clock.advanceTo(page, due + 2_000);
      const sibling = await verifySibling(runs, receipt);
      if (declined) return { now, sibling: sibling.id, targetSchedules: 0 };
      original = await settled(retry ? 'failed' : 'delivered');
      return { now, sibling: sibling.id, ...check(original, 1) };
    },
    async final() {
      await reloadAfterDelivery(page);
      if (declined) return verifyNoDelivery({ schedules, targetReceipts, q, runs });
      const final = await settled('delivered');
      assert.equal(final.run.id, original.run.id);
      assert.equal(final.delivery.id, original.delivery.id);
      assert.equal(final.delivery.idempotency_key, original.delivery.idempotency_key);
      const runParam = new URLSearchParams(routeOfUrl(page.url()).split('?')[1]).get('run');
      assert.equal(runParam, String(final.run.sequence), 'History selected the exact original run');
      return check(final, retry ? 2 : 1);
    },
  };
}

async function reloadAfterDelivery(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.difm));
  await new Promise((resolve) => setTimeout(resolve, 2200)); // at least two real scheduler ticks
}

function verifyNoDelivery({ schedules, targetReceipts, q, runs }) {
  assert.deepEqual(schedules(), []);
  assert.deepEqual(targetReceipts(), []);
  assert.deepEqual(q("SELECT id FROM notifications_events WHERE json_extract(event,'$.scheduleDelivery') IS NOT NULL AND lower(event) LIKE '%bring the demo adapter%'"), []);
  assert.deepEqual(q("SELECT id FROM scheduler_runs WHERE lower(schedule_name) LIKE '%bring the demo adapter%'"), []);
  return { schedules: 0, runs: 0, receipts: 0, sibling: runs(id(28, 1))[0].id };
}
