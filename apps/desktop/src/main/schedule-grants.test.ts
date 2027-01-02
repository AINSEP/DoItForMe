import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { classifyToolCallApproval } from '@jini-ai/core';
import { migrateScheduler } from '@difm/scheduler/sqlite';
import type { ApprovalSubject, DesktopScheduleInput } from '@difm/contracts';
import { bindScheduleApprovals, createDesktopSchedules } from '@difm/tasks/adapters';
import { bindExternalConfirmation } from '@difm/extensions/adapters';
import { bindMessageTools } from '@difm/messaging-notify/tools';
import { meteredSubject } from './commands/service.ts';
import { allowedBySchedule } from './schedule-approval-relay.ts';
import { migrateAppStorage } from './app-storage-migrations.ts';

type Ports = Parameters<typeof createDesktopSchedules>[0];
type Approve = (subject: ApprovalSubject) => boolean | Promise<boolean>;

const prompt: DesktopScheduleInput = {
  name: 'Daily report', timing: { kind: 'hourly', minute: 0 }, timezone: 'UTC', enabled: true, catchUp: true,
  job: { kind: 'agent', handler: 'run-prompt', input: { engine: 'codex', prompt: 'Send the report' } },
  limits: { timeMs: 60_000, tokens: 6144, costMicros: 0 },
};

/** The real message command, its real confirmation and the app's relay rule. Only the chat card and channel are stubs. */
function messaging() {
  const channel = { name: 'Telegram', account: 'bot', peer: { id: 'pairing-1', chatId: 'chat-1' }, attaches: true, revision: 'send-1' };
  const sent: string[] = [];
  const attached: string[] = [];
  const cards: string[] = [];
  const send = async (scope: Parameters<typeof allowedBySchedule>[0], text: string, files?: string[]) => {
    const confirm = bindExternalConfirmation({ reviewInWindow: async () => false,
      approve: async ({ proposal }) => {
        if (await allowedBySchedule(scope, proposal)) return Promise.resolve(true);
        cards.push(text);
        return Promise.resolve(false);
      } })({ label: 'external message', confirmation: 'Send?' });
    const [command] = bindMessageTools({
      messaging: {
        target: () => channel,
        send: async (input: { text: string }) => { sent.push(input.text); return { status: 'sent', messageId: 'm' }; },
        attach: async ({ attachment }: { attachment: { name: string } }) => {
          attached.push(attachment.name);
          return { kind: 'sent' };
        },
      },
      approveSend: confirm, approveFileSend: confirm, externalWritesAllowed: () => true,
      files: { granted: () => [], item: () => ({ name: 'report.pdf', mime: 'application/pdf', size: 1, shared: true }),
        read: async () => Uint8Array.of(1) },
    } as unknown as Parameters<typeof bindMessageTools>[0]);
    const caller = { actor: 'agent', tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } } };
    await command!.prepare({ channel: 'telegram', text, files }, caller as never).apply();
  };
  return { channel, sent, attached, cards, send };
}

async function fixture(context: { after: (close: () => unknown) => void }) {
  const db = new DatabaseSync(':memory:');
  migrateScheduler({ db });
  await migrateAppStorage({ db, file: ':memory:' });
  const chat = messaging();
  const requests: string[] = [];
  const jobs: { jobId: string; state: string }[] = [];
  let work: (approve: Approve) => Promise<void> = async () => {};
  const schedules = createDesktopSchedules({
    notifyApproval: (runId: string) => requests.push(runId),
    jobSignals: { record: (job: { jobId: string; state: string }) => jobs.push(job) },
    db, changed: () => {}, historyReady: Promise.resolve(), engines: () => [{ id: 'codex', name: 'Codex' }], deliveryTargets: () => [],
    packages: { list: () => [] }, tasks: {}, call: async () => ({}), readWeb: async () => assert.fail('No web read'),
    chats: { pinning: { list: () => [], setPinned: () => true } },
    trash: { live: '1', register: () => {}, importDeleted: () => {}, move: () => {} },
    createDelivery: () => ({ record: () => {}, status: () => undefined }),
    runEngine: async ({ approve }: { approve?: Approve }) => { await work(approve!); return 'Done'; },
  } as unknown as Ports);
  context.after(async () => { await schedules.close(); db.close(); });
  const { id } = schedules.save({ input: prompt });
  const run = async (trigger: 'scheduled' | 'manual', steps: (approve: Approve) => Promise<void>) => {
    work = steps;
    if (trigger === 'manual') schedules.runNow({ id });
    else {
      db.prepare('UPDATE scheduler_schedules SET next_at = ? WHERE id = ?').run(Date.now() - 1, id);
      schedules.resume();
      await new Promise((resolve) => { setTimeout(resolve, 20); });
    }
    await schedules.waitForRun({ id });
    const [last] = schedules.history({ id, limit: 1 });
    assert.equal(last?.status, 'succeeded', last?.summary);
    assert.equal(last.trigger === 'manual', trigger === 'manual');
    return last;
  };
  /** Sends each text in one run and reports how many of them raised a card. */
  const sends = async (texts: string[], trigger: 'scheduled' | 'manual' = 'scheduled') => {
    const before = chat.cards.length;
    await run(trigger, async (approve) => { for (const text of texts) await chat.send({ scheduled: true, scheduleApproval: approve }, text); });
    return chat.cards.length - before;
  };
  const allow = (maxCallsPerRun = 1) => {
    const [request] = schedules.approvals.list(id).requests;
    assert.ok(request);
    return schedules.approvals.allow({ id, requestId: request.id, maxCallsPerRun });
  };
  return { schedules, id, chat, run, sends, allow, requests, jobs };
}

test('a scheduled run uses the grant up to its cap, writes the use to history and takes changed content', async (context) => {
  const { sends, allow, chat, schedules, id } = await fixture(context);
  assert.equal(await sends(['Monday']), 1);
  const view = allow(2);
  assert.equal(view.grants.length, 1);
  assert.ok(!JSON.stringify(view.grants[0]!.rows).includes('chat-1'), 'The recipient id is not shown');
  assert.equal(await sends(['Tuesday', 'Tuesday again', 'Third']), 1);
  assert.deepEqual(chat.sent, ['Tuesday', 'Tuesday again']);
  const [last] = schedules.history({ id, limit: 1 });
  assert.equal(last!.entries.filter((entry) => entry.startsWith('Used a saved approval')).length, 2);
});

test('a changed target or tool revision, or a run started by hand, asks again', async (context) => {
  const { sends, allow, chat } = await fixture(context);
  await sends(['Monday']);
  allow();
  assert.equal(await sends(['Monday'], 'manual'), 1);
  chat.channel.peer = { id: 'pairing-2', chatId: 'chat-2' };
  assert.equal(await sends(['Monday']), 1);
  chat.channel.peer = { id: 'pairing-1', chatId: 'chat-1' };
  chat.channel.revision = 'send-2';
  assert.equal(await sends(['Monday']), 1);
  chat.channel.revision = 'send-1';
  assert.equal(await sends(['Monday']), 0);
});

test('an interactive chat never uses a grant', async (context) => {
  const { sends, allow, chat, run } = await fixture(context);
  await sends(['Monday']);
  allow();
  await run('scheduled', async (approve) => { await chat.send({ scheduleApproval: approve }, 'Monday'); });
  assert.deepEqual(chat.sent, []);
  assert.equal(chat.cards.length, 2);
});

test('with the content setting off, changed content asks again until the person allows it', async (context) => {
  const { sends, allow, schedules, id } = await fixture(context);
  await sends(['Monday']);
  assert.equal(allow().allowContentChanges, true);
  schedules.approvals.setContentChanges({ id, allow: false });
  assert.equal(await sends(['Monday']), 0);
  assert.equal(await sends(['Tuesday']), 1);
  const { grants: [grant], requests: [request] } = schedules.approvals.list(id);
  assert.ok(grant && request);
  assert.equal(request.replacesGrantId, grant.id);
  assert.deepEqual(schedules.approvals.dismiss({ id, requestId: request.id }), {
    allowContentChanges: false, grants: [grant], requests: [],
  });
  assert.equal(await sends(['Monday']), 0);
  assert.equal(await sends(['Tuesday']), 1);
  allow();
  assert.equal(await sends(['Tuesday']), 0);
});

test('an unquoted plugin lookup records spending and cannot be allowed, while a quote keeps its limit', async (t) => {
  const proposal = { id: randomUUID(), command: 'plugin.callRead', description: 'Lookup',
    payload: { plugin: 'fixture', tool: 'lookup' }, preview: { title: 'Read', detail: 'Lookup', confirmLabel: 'Read', revision: 'v1' } };
  const unquoted = meteredSubject(proposal).approvalSubject;
  assert.ok(unquoted);
  assert.equal(unquoted.spends, true);
  const quote = { quoteId: randomUUID(), currency: 'USD' as const, expiresAt: Date.now() + 60_000, maxChargeMicros: 1 };
  const quoted = meteredSubject({ ...proposal, preview: { ...proposal.preview, quote } }).approvalSubject;
  assert.ok(quoted);
  assert.equal(quoted.spends, false);
  assert.deepEqual(quoted.quote, quote);

  const { run, schedules, id, allow } = await fixture(t);
  await run('scheduled', async (approve) => { assert.equal(await approve(unquoted), false); });
  const [request] = schedules.approvals.list(id).requests;
  assert.equal(request?.spends, true);
  assert.throws(() => allow(), /cannot be allowed/u);
});

test('a payment always asks and cannot be allowed', async (context) => {
  const { run, schedules, id } = await fixture(context);
  const payment: ApprovalSubject = { toolId: 'integration.call', target: { tool: 'buy' }, revision: '1', title: 'Buy', rows: [], spends: true };
  await run('scheduled', async (approve) => { assert.equal(approve(payment), false); });
  const [request] = schedules.approvals.list(id).requests;
  assert.equal(request!.spends, true);
  assert.throws(() => schedules.approvals.allow({ id, requestId: request!.id, maxCallsPerRun: 1 }), /cannot be allowed/u);
  assert.deepEqual(schedules.approvals.dismiss({ id, requestId: request!.id }).requests, []);
});

test('removing a grant stops it during a run, and a new job or delivery target ends it', async (context) => {
  const { sends, allow, schedules, id, run, chat } = await fixture(context);
  await sends(['Monday']);
  const [grant] = allow(5).grants;
  await run('scheduled', async (approve) => {
    schedules.approvals.remove({ id, grantId: grant!.id });
    await chat.send({ scheduled: true, scheduleApproval: approve }, 'Monday');
  });
  assert.deepEqual(chat.sent, []);
  allow();
  schedules.save({ id, input: { ...prompt, name: 'Renamed' } });
  assert.equal(schedules.approvals.list(id).grants.length, 1);
  schedules.save({ id, input: { ...prompt, delivery: { kind: 'desktop' } } });
  assert.equal(schedules.approvals.list(id).grants.length, 0);
  await sends(['Monday']);
  allow();
  schedules.save({ id, input: { ...prompt, job: { kind: 'agent', handler: 'run-prompt', input: { engine: 'codex', prompt: 'Send something else' } } } });
  assert.equal(schedules.approvals.list(id).grants.length, 0);
  assert.equal(await sends(['Monday']), 1);
});

const accessing = (browserAccess: 'read-only' | 'full' | 'none'): DesktopScheduleInput => ({ ...prompt,
  job: { kind: 'agent', handler: 'run-prompt', input: { engine: 'codex', prompt: 'Send the report', browserAccess } } });

test('storing the default browser access keeps the grant and its use, and any other access ends it', async (context) => {
  const { sends, allow, schedules, id } = await fixture(context);
  schedules.approvals.setContentChanges({ id, allow: false });
  await sends(['Monday']);
  allow();
  schedules.save({ id, input: { ...accessing('read-only'), name: 'Renamed' } });
  assert.equal(schedules.approvals.list(id).grants.length, 1);
  assert.equal(await sends(['Monday']), 0);
  assert.equal(await sends(['Tuesday']), 1);
  assert.ok(schedules.approvals.list(id).requests[0]?.replacesGrantId);
  schedules.save({ id, input: accessing('full') });
  assert.equal(schedules.approvals.list(id).grants.length, 0);
});

test('a schedule stored without a browser access value loses its grant when saved with none', async (context) => {
  const { sends, allow, schedules, id } = await fixture(context);
  await sends(['Monday']);
  allow();
  schedules.save({ id, input: accessing('none') });
  assert.equal(schedules.approvals.list(id).grants.length, 0);
});

test('allowing text changes does not let a schedule add a file to a previously approved text send', async (context) => {
  const { sends, allow, chat, run } = await fixture(context);
  assert.equal(await sends(['Monday']), 1);
  assert.equal(allow().allowContentChanges, true);
  await run('scheduled', async (approve) => {
    await chat.send({ scheduled: true, scheduleApproval: approve }, 'Tuesday', ['report']);
  });
  assert.deepEqual(chat.cards, ['Monday', 'Tuesday']);
  assert.deepEqual(chat.sent, []);
  assert.deepEqual(chat.attached, []);
});

test('allow refuses an overwritten request and the current request can be approved separately', async (context) => {
  const { sends, schedules, id } = await fixture(context);
  schedules.approvals.setContentChanges({ id, allow: false });
  assert.equal(await sends(['Monday']), 1);
  const [shown] = schedules.approvals.list(id).requests;
  assert.equal(shown?.rows.find(({ label }) => label === 'Message')?.value, 'Monday');
  assert.equal(await sends(['Tuesday']), 1);
  assert.throws(() => schedules.approvals.allow({ id, requestId: shown!.id, maxCallsPerRun: 1 }), /request changed/u);
  assert.throws(() => schedules.approvals.dismiss({ id, requestId: shown!.id }), /request changed/u);
  const { grants, requests: [current] } = schedules.approvals.list(id);
  assert.deepEqual(grants, []);
  assert.equal(current?.rows.find(({ label }) => label === 'Message')?.value, 'Tuesday');
  schedules.approvals.allow({ id, requestId: current!.id, maxCallsPerRun: 1 });
  assert.equal(await sends(['Monday']), 1);
  assert.equal(await sends(['Tuesday']), 0);
});

test('payment, purchase, deletion and moving to Trash never use a saved action', async (t) => {
  const { run, allow, schedules, id } = await fixture(t);
  for (const tool of ['pay', 'purchase', 'delete', 'move_to_trash']) {
    const subject = { toolId: 'integration.call', target: { tool }, revision: '1', title: tool, rows: [] };
    await run('scheduled', async (approve) => { assert.equal(await approve(subject), false); });
    allow();
    const { spends, confirmation } = classifyToolCallApproval({ toolName: tool, args: {}, connectedTool: true });
    await run('scheduled', async (approve) => { assert.equal(await approve({ ...subject, spends, deletes: confirmation === 'confirm-destructive' }), false); });
    assert.ok(schedules.approvals.list(id).grants.length);
  }
});

test('quoted reads require a grant and a limit and count earlier reservations after reopening', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'schedule-limits-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'app.db');
  const id = 'schedule';
  const notified: string[] = [];
  const open = async () => {
    const db = new DatabaseSync(file);
    migrateScheduler({ db });
    await migrateAppStorage({ db, file });
    const approvals = bindScheduleApprovals({ db, now: Date.now, find: () => prompt, changed: () => {},
      notifyApproval: (runId) => notified.push(runId) });
    const run = (runId: string) => approvals.forRun({ runId, scheduleId: id, signal: new AbortController().signal,
      trigger: 'cron', record: () => {}, reserve: () => {}, check: () => {}, limits: prompt.limits });
    return { db, approvals, run };
  };
  const read = (maxChargeMicros: number): ApprovalSubject => ({
    toolId: 'plugin.callRead', title: 'Lookup', rows: [], revision: 'v1', target: { plugin: 'fixture', tool: 'lookup' },
    quote: { quoteId: randomUUID(), currency: 'USD', expiresAt: Date.now() + 60_000, maxChargeMicros },
  });
  const { db, approvals, run } = await open();
  assert.equal(await run('first')(read(1)), false);
  const [request] = approvals.list(id).requests;
  approvals.allow({ id, requestId: request!.id, maxCallsPerRun: 5 });
  assert.equal(await run('unset')(read(1)), false);
  approvals.setLimit({ id, limit: { capMicros: 10, currency: 'USD' } });
  assert.equal(await run('over')(read(11)), false);
  const claim = run('together');
  assert.equal(await claim(read(6)), true);
  assert.equal(await claim(read(5)), false);
  assert.equal(await run('resume')(read(6)), true);
  db.close();
  const reopened = await open();
  t.after(() => reopened.db.close());
  assert.equal(await reopened.run('resume')(read(5)), false);
  assert.deepEqual(notified, ['first', 'unset', 'over', 'together', 'resume']);
});

test('an approval notification identifies the same scheduled job as its recorded outcome', async (t) => {
  const { sends, requests, jobs, allow } = await fixture(t);
  assert.equal(await sends(['Monday']), 1);
  assert.equal(requests.length, 1);
  assert.deepEqual(jobs.map(({ jobId, state }) => [jobId, state]), [[requests[0], 'running'], [requests[0], 'succeeded']]);
  allow();
  assert.equal(await sends(['Tuesday']), 0);
  assert.equal(requests.length, 1);
  assert.equal(jobs.length, 4);
  assert.notEqual(jobs[3]?.jobId, requests[0]);
});
