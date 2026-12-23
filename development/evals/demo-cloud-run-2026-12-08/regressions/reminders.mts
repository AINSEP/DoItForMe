import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { bindScheduleDelivery } from '../../../../apps/desktop/src/main/composition/bridges/tasks-notifications.ts';
import { CommandRegistry, type Caller, type Operation } from '../../../../packages/commands/src/index.ts';
import { registerScheduleCatalog } from '../../../../features/tasks/src/tools/schedules.ts';
import { scheduleInput } from '../../../../packages/contracts/src/task-schedules.ts';

type Ports = Parameters<typeof registerScheduleCatalog>;
const caller = { actor: 'agent', origin: 'ai-run', scope: randomUUID(), turn: randomUUID(), timeZone: 'America/Los_Angeles' } as const;

function catalog(
  approve: (proposal: { risk?: string; payload: unknown; refused?: (reason: 'declined' | 'expired') => void }) => Promise<boolean>,
  delivery?: Pick<ReturnType<typeof bindScheduleDelivery>, 'retry' | 'revision' | 'preview'>,
  create: Ports[0]['create'] = () => assert.fail('This test must not create a reminder'),
) {
  const operations: Operation[] = [];
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: (row) => operations.push({ ...row }), approve });
  const service = {
    equivalent: () => undefined, list: () => [], proposals: { list: () => [] },
    retryDelivery: delivery?.retry ?? (() => assert.fail('No delivery should run in this registry-only test')),
    deliveryRevision: delivery?.revision ?? (() => assert.fail('No delivery approval should run in this registry-only test')),
    deliveryPreview: delivery?.preview ?? (() => assert.fail('No delivery preview should run in this registry-only test')),
    runNow: () => assert.fail('Retry must not start a scheduler run'),
    create,
  } as unknown as Ports[0];
  registerScheduleCatalog(service, {
    registry: registry as unknown as Ports[1]['registry'], navigate: () => {},
    watchTrashPreview: (detail) => ({ title: 'Trash watch', detail, confirmLabel: 'Trash' }),
  });
  return { registry, operations };
}

// Owner decision 2026-12-13: only permanent deletes confirm, so a reminder saves without a card.
test('an agent saves a reminder directly and the audit records it as local-reversible', async () => {
  let created = 0;
  const { registry, operations } = catalog(
    async () => assert.fail('A reminder must not ask for approval'),
    undefined,
    (() => { created++; return { id: 'reminder' }; }) as unknown as Ports[0]['create'],
  );
  await registry.invoke('schedule.create', { text: 'Bring the demo adapter', at: '2026-12-09T09:00:00-08:00' }, caller);
  assert.equal(created, 1);
  const rows = operations.filter(({ command }) => command === 'schedule.create');
  assert.ok(rows.length > 0);
  assert.ok(rows.every(({ risk }) => risk === 'local-reversible'));
});

test('owner approval retries only the original delivery receipt and does not create a scheduler run', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE scheduler_runs (id TEXT PRIMARY KEY, sequence INTEGER);
    CREATE TABLE notifications_desktop_events (run_sequence INTEGER, severity TEXT);
    CREATE TABLE notifications_events (id TEXT PRIMARY KEY, event TEXT);
    CREATE TABLE notifications_fenced_outbox (id TEXT PRIMARY KEY, idempotency_key TEXT, scope TEXT, status TEXT,
      attempts INTEGER, attempts_before_retry INTEGER, claim_token TEXT, lease_expires_at TEXT, next_attempt_at TEXT, unresolved_attempt INTEGER);`);
  const runId = randomUUID();
  const decoyId = randomUUID();
  const getRun = db.prepare('SELECT * FROM scheduler_runs ORDER BY sequence');
  const getDelivery = db.prepare('SELECT * FROM notifications_fenced_outbox WHERE idempotency_key = ?');
  const event = (id: string) => 'schedule-delivery:' + id;
  for (const [index, id] of [runId, decoyId].entries()) {
    db.prepare('INSERT INTO scheduler_runs VALUES (?, ?)').run(id, index + 1);
    db.prepare('INSERT INTO notifications_events VALUES (?, ?)').run(event(id),
      JSON.stringify({ title: 'Scheduled reminder', body: 'Bring the demo adapter', scheduleDelivery: { label: 'Desktop' } }));
    db.prepare('INSERT INTO notifications_fenced_outbox VALUES (?, ?, ?, ?, 3, 2, ?, ?, ?, NULL)')
      .run(randomUUID(), event(id), 'desktop', 'failed', '', '2026-12-08', '2026-12-08');
  }
  let wakes = 0;
  const delivery = bindScheduleDelivery({ db, notifications: { hasChannel: (channel: string) => channel === 'desktop',
    changed: () => {}, wake: () => { wakes++; } } as unknown as Parameters<typeof bindScheduleDelivery>[0]['notifications'] });
  const target = getDelivery.get(event(runId))!;
  const decoy = getDelivery.get(event(decoyId));
  const runs = getRun.all();
  let accepted = false;
  let approvals = 0;
  const { registry } = catalog(async ({ risk, payload, refused }) => {
    approvals++;
    assert.equal(risk, 'external');
    assert.deepEqual(payload, { id: runId });
    assert.deepEqual(getDelivery.get(event(runId)), target);
    if (!accepted) refused?.('declined');
    return accepted;
  }, delivery);
  await assert.rejects(registry.invoke('schedule.retryDelivery', { id: runId }, caller), /approval was declined/);
  assert.deepEqual(getDelivery.get(event(runId)), target);
  assert.equal(wakes, 0);
  accepted = true;
  await registry.invoke('schedule.retryDelivery', { id: runId }, caller);
  const next = getDelivery.get(event(runId))!;
  assert.deepEqual({ ...next }, { ...target, status: 'pending', attempts: 0, attempts_before_retry: 5, next_attempt_at: next.next_attempt_at });
  assert.deepEqual(getDelivery.get(event(decoyId)), decoy);
  assert.deepEqual(getRun.all(), runs);
  assert.equal(db.prepare('SELECT count(*) AS total FROM notifications_fenced_outbox').get()?.total, 2);
  assert.equal(approvals, 2);
  assert.equal(wakes, 1);
});

test('an assistant can request retry of a specific failed delivery without rerunning the reminder', () => {
  const { registry } = catalog(async () => false);
  const command = registry.describe('schedule.retryDelivery');
  assert.ok(command, 'the exact-delivery command must exist');
  assert.notEqual(command.uiOnly, true, 'the same scoped retry action must be available to chat, with owner approval');
  assert.deepEqual(command.inputSchema.required, ['id']);
  assert.equal(command.risk, 'external');
});

test('a prompt run can run once ("top 3 stories on yahoo.com at noon tomorrow"), but a watch cannot', () => {
  const once = { name: 'Yahoo top 3', timezone: 'America/Los_Angeles', enabled: true, catchUp: false, timing: { kind: 'once', at: Date.parse('2026-12-10T12:00:00-08:00') } };
  const prompt = { ...once, job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Give me the top 3 stories on yahoo.com' } },
    delivery: { kind: 'desktop' }, limits: { timeMs: 300_000, tokens: 80_000, costMicros: 0 } };
  const watch = { ...once, job: { kind: 'model-free', handler: 'watch-url', input: { url: 'https://example.com' } }, limits: { timeMs: 30_000, tokens: 0, costMicros: 0 } };
  assert.equal(scheduleInput.safeParse(prompt).success, true);
  assert.equal(scheduleInput.safeParse(watch).success, false);
});
