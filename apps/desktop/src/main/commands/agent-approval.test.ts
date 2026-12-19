import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry, defineCommand, type Caller, type Operation } from '@difm/commands';
import type { TaskArtifact } from '@difm/contracts';
import { registerTaskDraftCommands } from '@difm/tasks/tools';
import { z } from 'zod';
import { createDesktopCommands } from './service.ts';

const command = defineCommand<Caller>();

test('the registry rejects delegated approval on commands that require an agent to ask a person', () => {
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async () => assert.fail('Registration should never request approval.') });
  const fixture = {
    description: 'Update a sample.', risk: 'local-reversible', agentNeedsPerson: true,
    input: z.strictObject({}), output: z.null(), apply: () => null,
  } as const;
  assert.throws(() => registry.register(command({ ...fixture, id: 'sample.static', handlesApproval: true })),
    /sample\.static cannot combine agentNeedsPerson with handlesApproval/u);
  assert.throws(() => registry.register(command({ ...fixture, id: 'sample.conditional',
    handlesApproval: () => assert.fail('Registration should never evaluate delegation.') })),
  /sample\.conditional cannot combine agentNeedsPerson with handlesApproval/u);
  assert.deepEqual(registry.allInfos(), []);
});

const agent = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'request' } as const;
const person = { actor: 'user', origin: 'renderer', scope: 'test', turn: 'click' } as const;

function approvalHarness(accepted: boolean) {
  const events: string[] = [];
  const registry = new CommandRegistry<Caller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ command: id }) => {
      events.push('approve ' + id);
      return accepted;
    },
  });
  const sample = {
    description: 'Update a sample.', input: z.strictObject({}), output: z.null(),
    apply: () => { events.push('apply'); return null; },
  };
  registry.register(command({ ...sample, id: 'sample.confirm', risk: 'local-reversible', agentNeedsPerson: true }));
  return { registry, events, sample };
}

test('a flagged local command only applies after agent approval, while a person can act directly', async () => {
  const { registry, events } = approvalHarness(true);
  await registry.invoke('sample.confirm', {}, agent);
  assert.deepEqual(events, ['approve sample.confirm', 'apply']);
  await registry.invoke('sample.confirm', {}, person);
  assert.deepEqual(events, ['approve sample.confirm', 'apply', 'apply']);
});

test('declining a flagged local command blocks agents even on a future transport', async () => {
  // Current Caller variants pair each actor with one origin. Simulate another origin so an origin-only gate fails this test.
  const future = { ...agent, origin: 'future' } as unknown as Caller;
  for (const caller of [agent, future]) {
    const { registry, events } = approvalHarness(false);
    await assert.rejects(registry.invoke('sample.confirm', {}, caller), { status: 'declined' });
    assert.deepEqual(events, ['approve sample.confirm']);
  }
});

test('ordinary local writes stay direct and delegated external approval is decided per call', async () => {
  const { registry, events, sample } = approvalHarness(false);
  registry.register(command({ ...sample, id: 'sample.local', risk: 'local-reversible' }));
  registry.register(command({ ...sample, id: 'sample.external', risk: 'external',
    handlesApproval: (caller) => caller.scope === 'delegated' }));
  await registry.invoke('sample.local', {}, agent);
  await registry.invoke('sample.external', {}, { ...agent, scope: 'delegated' });
  await assert.rejects(registry.invoke('sample.external', {}, agent), { status: 'declined' });
  assert.deepEqual(events, ['apply', 'apply', 'approve sample.external']);
});

test('a command that always handles approval does not prompt twice', async () => {
  const { registry, events, sample } = approvalHarness(false);
  registry.register(command({ ...sample, id: 'sample.delegated', risk: 'external', handlesApproval: true }));
  await registry.invoke('sample.delegated', {}, agent);
  assert.deepEqual(events, ['apply']);
});

test('an unrelated write during review leaves consent valid and consent is logged before apply', async () => {
  const operations: Operation[] = [];
  const registry = new CommandRegistry<Caller>({
    newId: randomUUID, now: Date.now, log: (operation) => operations.push(operation),
    approve: async () => {
      await registry.invoke('sample.unrelated', {}, person);
      return true;
    },
  });
  const sample = { input: z.strictObject({}), output: z.null(), risk: 'local-reversible' } as const;
  registry.register(command({ ...sample, id: 'sample.unrelated', description: 'Update an unrelated item.', apply: () => null }));
  registry.register(command({ ...sample, id: 'sample.reviewed', description: 'Update the reviewed item.',
    agentNeedsPerson: true, revision: () => 'reviewed-item-revision',
    apply: () => {
      const reviewed = operations.findLast(({ command: id }) => id === 'sample.reviewed');
      assert.equal(reviewed?.state, 'started');
      assert.equal(reviewed?.approvalDecision, 'approved');
      return null;
    },
  }));
  assert.equal(await registry.invoke('sample.reviewed', {}, agent), null);
});

test('approval decisions persist separately from the initiator and preserve existing operation rows', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE command_operations (
    id TEXT PRIMARY KEY, command TEXT NOT NULL, actor TEXT NOT NULL, scope TEXT NOT NULL,
    turn TEXT NOT NULL, risk TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL
  ) STRICT;
  INSERT INTO command_operations VALUES ('prior', 'sample.audit', 'agent', 'test', 'prior', 'local-reversible', 0, 'applied');`);
  let approved = false;
  const desktop = createDesktopCommands({ db, changed: () => {}, approve: async () => approved });
  desktop.registry.register(command({ id: 'sample.audit', description: 'Update a sample.', risk: 'local-reversible',
    agentNeedsPerson: true, input: z.strictObject({}), output: z.null(), apply: () => null }));
  const signal = new AbortController().signal;
  approved = true;
  assert.equal(await desktop.registry.invoke('sample.audit', {}, { ...agent, turn: 'accepted', signal }), null);
  approved = false;
  await assert.rejects(desktop.registry.invoke('sample.audit', {}, { ...agent, turn: 'denied', signal }), { status: 'declined' });
  await desktop.registry.invoke('sample.audit', {}, person);
  const entries = db.prepare(`
    SELECT turn, actor, state, approval_decision FROM command_operations WHERE command = 'sample.audit' ORDER BY turn
  `).all();
  assert.deepEqual(entries.map((row) => ({ ...row })), [
    { turn: 'accepted', actor: 'agent', state: 'applied', approval_decision: 'approved' },
    { turn: 'click', actor: 'user', state: 'applied', approval_decision: null },
    { turn: 'denied', actor: 'agent', state: 'failed', approval_decision: 'declined' },
    { turn: 'prior', actor: 'agent', state: 'applied', approval_decision: null },
  ]);
});

test('draft approval records local risk and asks a person even on a new agent transport', async () => {
  const id = randomUUID();
  const taskId = randomUUID();
  let state: TaskArtifact['state'] = 'draft';
  let approved = false;
  const registry = new CommandRegistry<Caller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ command, payload, risk, preview }) => {
      assert.equal(command, 'task.approveDraft');
      assert.deepEqual(payload, { id });
      assert.equal(risk, 'local-reversible');
      assert.equal(preview?.detail, 'Sample task\n\nLetter\n\nDraft text');
      return approved;
    },
  });
  registerTaskDraftCommands({ registry, tasks: {
    readDraft: () => ({ id, taskId, taskTitle: 'Sample task', kind: 'Letter', state,
      content: 'Draft text', fileRef: null, createdAt: '2026-01-01T00:00:00Z' }),
    approve: (input) => { assert.deepEqual(input, { id }); state = 'approved'; },
    editDraft: () => assert.fail('Approval should only change the draft state.'),
  } });
  const future = { ...agent, origin: 'future' } as unknown as Caller;
  await assert.rejects(registry.invoke('task.approveDraft', { id }, future), { status: 'declined' });
  assert.equal(state, 'draft');
  approved = true;
  assert.equal(await registry.invoke('task.approveDraft', { id }, future), null);
  assert.equal(state, 'approved');
});

function queuedApproval(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  let showCard: (() => void) | undefined;
  let cardShown: Promise<void> = Promise.resolve();
  let writes = 0;
  const desktop = createDesktopCommands({ db, changed: () => showCard?.() });
  const id = 'sample.queued';
  desktop.registry.register(command({ id, description: 'Update a sample.', risk: 'local-reversible',
    agentNeedsPerson: true, input: z.strictObject({}), output: z.number(), apply: () => ++writes }));
  t.after(() => { desktop.close(); db.close(); });
  return {
    desktop, writes: () => writes,
    invoke: (caller: Caller) => {
      cardShown = new Promise<void>((resolve) => { showCard = resolve; });
      return desktop.registry.invoke(id, {}, caller);
    },
    waitForCard: async () => {
      await cardShown;
      const [card] = desktop.state().approvals;
      assert.ok(card);
      assert.equal(card.command, id);
      return card;
    },
  };
}

test('an agent write waits for a desktop card answer and a person can write directly', { timeout: 2_000 }, async (t) => {
  const { desktop, invoke, waitForCard, writes } = queuedApproval(t);
  const pending = invoke(agent);
  const card = await waitForCard();
  assert.equal(writes(), 0);
  desktop.answer({ id: card.id, approved: true });
  assert.equal(await pending, 1);
  assert.deepEqual(desktop.state().approvals, []);
  assert.equal(await invoke(person), 2);
  assert.deepEqual(desktop.state().approvals, []);
});

test('declining or closing the desktop approval queue leaves the requested state unchanged', { timeout: 2_000 }, async (t) => {
  const { desktop, invoke, waitForCard, writes } = queuedApproval(t);
  const denied = invoke(agent);
  const card = await waitForCard();
  desktop.answer({ id: card.id, approved: false });
  await assert.rejects(denied, { status: 'declined' });
  assert.equal(writes(), 0);

  const abandoned = invoke(agent);
  await waitForCard();
  desktop.close();
  await assert.rejects(abandoned, { status: 'declined' });
  assert.equal(writes(), 0);
  assert.deepEqual(desktop.state().approvals, []);
});
