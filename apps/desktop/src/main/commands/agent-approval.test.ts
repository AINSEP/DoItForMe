import { migrateAppStorage } from '../app-storage-migrations.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CHANGED, CommandRefusal, CommandRegistry, defineCommand, type Caller, type Operation, type Target } from '@difm/commands';
import type { TaskArtifact } from '@difm/contracts';
import { registerTaskDraftCommands } from '@difm/tasks/tools';
import { z } from 'zod';
import { approvalLifetimeMs, type CommandCaller } from '@difm/contracts';
import { bindCommandSurface } from './mcp.ts';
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
    approve: async ({ command: id, refused }) => {
      events.push('approve ' + id);
      if (!accepted) refused?.('declined');
      return accepted;
    },
  });
  const sample = {
    description: 'Update a sample.', approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless' as const, reason: 'The fixture only records calls.' } }, input: z.strictObject({}), output: z.null(),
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
    agentNeedsPerson: true, approvalBinding: { definitionVersion: '1', freshness: {
      kind: 'revision', readRevision: async () => [{ kind: 'sample', id: 'reviewed', version: 'reviewed-item-revision' }],
    } },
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
  await migrateAppStorage({ db, file: ':memory:' });
  let decision: 'approved' | 'declined' | 'expired' = 'approved';
  const desktop = createDesktopCommands({ db, changed: () => {}, approve: async ({ refused }) => {
    if (decision !== 'approved') refused?.(decision);
    return decision === 'approved';
  } });
  desktop.registry.register(command({ id: 'sample.audit', description: 'Update a sample.', risk: 'local-reversible',
    agentNeedsPerson: true, approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: 'The fixture tests the audit log.' } },
    input: z.strictObject({}), output: z.null(), apply: () => null }));
  const signal = new AbortController().signal;
  assert.equal(await desktop.registry.invoke('sample.audit', {}, { ...agent, turn: 'accepted', signal }), null);
  decision = 'declined';
  await assert.rejects(desktop.registry.invoke('sample.audit', {}, { ...agent, turn: 'denied', signal }), { status: 'declined' });
  decision = 'expired';
  const observed: unknown[] = [];
  const tool = { context: { executionId: 'expired', principal: { id: 'owner', roles: [] },
    run: { id: 'expired' }, input: {}, signal },
  options: { onApprovalStateChange: (state: unknown) => { observed.push(state); } } };
  await assert.rejects(desktop.registry.invoke('sample.audit', {}, { ...agent, turn: 'expired', signal, tool }), { status: 'expired' });
  desktop.close();
  createDesktopCommands({ db, changed: () => {} }).close();
  await desktop.registry.invoke('sample.audit', {}, person);
  const entries = db.prepare(`
    SELECT turn, actor, state, approval_decision FROM command_operations WHERE command = 'sample.audit' ORDER BY turn
  `).all();
  assert.deepEqual(entries.map((row) => ({ ...row })), [
    { turn: 'accepted', actor: 'agent', state: 'applied', approval_decision: 'approved' },
    { turn: 'click', actor: 'user', state: 'applied', approval_decision: null },
    { turn: 'denied', actor: 'agent', state: 'failed', approval_decision: 'declined' },
    { turn: 'expired', actor: 'agent', state: 'failed', approval_decision: 'expired' },
    { turn: 'prior', actor: 'agent', state: 'applied', approval_decision: null },
  ]);
  assert.deepEqual(observed, [{ pending: true }, { pending: false, decision: 'expired' }]);
});

test('the operation ledger skips status polling and preserves every existing row', async (t) => {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  t.after(() => db.close());
  // The age-stamped and legacy rows below reproduce both sides of the former retention policy.

  // Only inserts by this version get a retention timestamp. Startup has no live undo history.
  db.exec(`INSERT INTO command_operations
    (id, command, actor, scope, turn, risk, at, state, approval_decision, retained_from) VALUES
    ('legacy', 'skill.status', 'user', 'test', 'one', 'read', 0, 'applied', NULL, NULL),
    ('old', 'sample.audit', 'user', 'test', 'two', 'local-reversible', 0, 'applied', NULL, 0),
    ('pending', 'sample.audit', 'user', 'test', 'three', 'local-reversible', 0, 'started', NULL, 0),
    ('approved', 'sample.audit', 'user', 'test', 'four', 'local-reversible', 0, 'applied', 'approved', 0)`);
  const rows = db.prepare('SELECT * FROM command_operations ORDER BY id');
  const existing = rows.all();
  const desktop = createDesktopCommands({ db, changed: () => {} });
  for (const id of ['skill.status', 'browser.control_status', 'secrets.cardStatus', 'messaging.receipt']) {
    desktop.registry.register(command({ id, description: 'Read status.', risk: 'read',
      input: z.strictObject({}), output: z.null(), apply: () => null }));
    assert.equal(await desktop.registry.invoke(id, {}, person), null);
  }
  assert.deepEqual(rows.all(), existing);
  desktop.registry.register(command({ id: 'sample.read', description: 'Read a sample.', risk: 'read',
    input: z.strictObject({}), output: z.null(), apply: () => null }));
  assert.equal(await desktop.registry.invoke('sample.read', {}, person), null);
  desktop.close();
  createDesktopCommands({ db, changed: () => {} }).close();
  assert.deepEqual(rows.all().filter(({ command }) => command !== 'sample.read'), existing);
  const reads = db.prepare("SELECT state, retained_from FROM command_operations WHERE command = 'sample.read'").all();
  assert.deepEqual(reads.map((row) => ({ ...row })), [{ state: 'applied', retained_from: null }]);
});

test('draft approval records local risk and asks a person even on a new agent transport', async () => {
  const id = randomUUID();
  const taskId = randomUUID();
  let state: TaskArtifact['state'] = 'draft';
  let approved = false;
  const registry = new CommandRegistry<Caller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ command, payload, risk, preview, refused }) => {
      assert.equal(command, 'task.approveDraft');
      assert.deepEqual(payload, { id });
      assert.equal(risk, 'local-reversible');
      assert.equal(preview?.detail, 'Sample task\n\nLetter\n\nDraft text');
      if (!approved) refused?.('declined');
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

async function queuedApproval(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  let showCard: (() => void) | undefined;
  let cardShown: Promise<void> = Promise.resolve();
  let writes = 0;
  const desktop = createDesktopCommands({ db, changed: () => showCard?.() });
  const id = 'sample.queued';
  desktop.registry.register(command({ id, description: 'Update a sample.', risk: 'local-reversible',
    agentNeedsPerson: true, approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: 'The fixture counts writes.' } },
    input: z.strictObject({}), output: z.number(), apply: () => ++writes }));
  t.after(() => { desktop.close(); db.close(); });
  const awaitingCard = <T>(start: () => T) => {
    cardShown = new Promise<void>((resolve) => { showCard = resolve; });
    return start();
  };
  return {
    desktop, db, writes: () => writes, awaitingCard,
    invoke: (caller: Caller) => awaitingCard(() => desktop.registry.invoke(id, {}, caller)),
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
  const { desktop, invoke, waitForCard, writes } = await queuedApproval(t);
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
  const { desktop, db, invoke, waitForCard, writes } = await queuedApproval(t);
  const denied = invoke(agent);
  const card = await waitForCard();
  desktop.answer({ id: card.id, approved: false });
  await assert.rejects(denied, { status: 'declined' });
  assert.equal(writes(), 0);

  const abandoned = invoke(agent);
  await waitForCard();
  desktop.close();
  // Closing the app is not the owner declining.
  await assert.rejects(abandoned, { status: 'not-approved' });
  assert.deepEqual(db.prepare('SELECT approval_decision FROM command_operations ORDER BY rowid').all()
    .map(({ approval_decision }) => approval_decision), ['declined', 'cancelled']);
  assert.equal(writes(), 0);
  assert.deepEqual(desktop.state().approvals, []);
});

const declinedMessage = 'Command approval was declined, so nothing ran.';
const expiredMessage = 'Command approval expired before anyone answered, so nothing ran.';

test('the desktop queue tells a declined card, an expired card and a stopped run apart', { timeout: 2_000 }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { desktop, invoke, waitForCard, writes } = await queuedApproval(t);
  const denied = invoke(agent);
  desktop.answer({ id: (await waitForCard()).id, approved: false });
  await assert.rejects(denied, { status: 'declined', message: declinedMessage });

  const unanswered = invoke(agent);
  await waitForCard();
  t.mock.timers.tick(approvalLifetimeMs);
  await assert.rejects(unanswered, { status: 'expired', message: expiredMessage });

  const run = new AbortController();
  const stopped = invoke({ ...agent, signal: run.signal });
  await waitForCard();
  run.abort();
  await assert.rejects(stopped, { status: 'cancelled', message: 'Command approval was cancelled.' });
  assert.equal(writes(), 0);
  assert.deepEqual(desktop.state().approvals, []);
});

test('the AI dispatch reply for a declined or expired approval says whether to ask again', { timeout: 2_000 }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { desktop, awaitingCard, waitForCard, writes } = await queuedApproval(t);
  const abort = new AbortController();
  t.after(() => abort.abort());
  const surface = bindCommandSurface({ registry: desktop.registry, keywords: () => ({}),
    scopeOf: () => ({ libraryChatId: 'fixture-chat', toolProfile: 'full', externalWritesAllowed: true }) });
  const runId = 'agent-run';
  const dispatch = () => awaitingCard(() => surface.executeTool({
    runId, commit: (data, signal) => surface.bridge.handler({
      executionId: randomUUID(), principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: runId },
      input: data, signal: signal ?? abort.signal,
    }),
  }, { name: 'execute_delegated_tool', input: { toolId: 'sample.queued', input: {} } }));
  const expectRefusal = async (pending: ReturnType<typeof dispatch>, code: string, message: string) => {
    const reply = await pending;
    assert.equal(reply.isError, true);
    assert.equal(reply.structuredContent?.['code'], code);
    assert.ok(JSON.stringify(reply.content).includes(message), JSON.stringify(reply.content));
  };

  const denied = dispatch();
  desktop.answer({ id: (await waitForCard()).id, approved: false });
  await expectRefusal(denied, 'declined', `${declinedMessage} Do not ask again unless the owner wants it.`);

  const unanswered = dispatch();
  await waitForCard();
  t.mock.timers.tick(approvalLifetimeMs);
  await expectRefusal(unanswered, 'expired', `${expiredMessage} Ask again if the change is still wanted.`);
  assert.equal(writes(), 0);
});

test('phone review and relayed chat cards carry their refusal reason to the command', async (t) => {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  let relayed: 'declined' | 'expired' | undefined;
  const desktop = createDesktopCommands({ db, changed: () => {}, approve: async ({ refused }) => {
    if (relayed) refused?.(relayed);
    return false;
  } });
  t.after(() => { desktop.close(); db.close(); });
  let writes = 0;
  desktop.registry.register(command({ id: 'sample.destroy', description: 'Remove a sample.', risk: 'destructive',
    approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: 'The fixture counts writes.' } },
    input: z.strictObject({}), output: z.number(), apply: () => ++writes }));
  const caller: CommandCaller = { ...agent, signal: new AbortController().signal };
  const viaPhone = (reason: string): CommandCaller => ({ ...caller, chatScope: { externalWritesAllowed: false,
    phone: { confirmReview: async () => ({ confirmed: false, result: { cancelled: true, reason } }) } as unknown as NonNullable<NonNullable<CommandCaller['chatScope']>['phone']> } });
  const refusedWith = (who: CommandCaller, status: string) => assert.rejects(desktop.registry.invoke('sample.destroy', {}, who), { status });

  await refusedWith(viaPhone('reject'), 'declined');
  await refusedWith(viaPhone('expired'), 'expired');
  await refusedWith(viaPhone('cancelled'), 'not-approved');
  relayed = 'expired';
  await refusedWith(caller, 'expired');
  relayed = 'declined';
  await refusedWith(caller, 'declined');
  relayed = undefined;
  await refusedWith(caller, 'not-approved');
  assert.equal(writes, 0);
});

test('an external command sends its review to the paired phone without asking the desktop', async (t) => {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  const desktop = createDesktopCommands({ db, changed: () => {}, approve: () => assert.fail('Phone review used desktop') });
  t.after(() => { desktop.close(); db.close(); });
  desktop.registry.register(command({ id: 'sample.send', description: 'Send.', risk: 'external',
    approvalCopy: { title: 'Send?', summary: 'Send the message.', actionVerb: 'Send' },
    approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: 'The fixture checks the route.' } },
    input: z.strictObject({ text: z.string() }), output: z.string(), apply: ({ text }) => text }));
  const signal = new AbortController().signal;
  const phone = { confirmReview: async (review: unknown, providedSignal: AbortSignal) => {
    assert.deepEqual(review, { connectionLabel: 'Do It For Me', remoteName: 'sample.send', title: 'Send?',
      about: 'Send the message.', arguments: { text: 'hello' }, destructive: false });
    assert.equal(providedSignal, signal);
    return { confirmed: true as const };
  } } as NonNullable<NonNullable<CommandCaller['chatScope']>['phone']>;
  const result = await desktop.registry.invoke('sample.send', { text: 'hello' },
    { ...agent, signal, chatScope: { phone, externalWritesAllowed: false } });
  assert.equal(result, 'hello');
});

test('registration rejects a gated command with no approval binding', () => {
  const registry = new CommandRegistry<Caller>({
    newId: () => 'approval', now: () => 0, log: () => {},
    approve: async () => assert.fail('Registration must not ask for approval.'),
  });
  const spec = {
    id: 'sample.write', description: 'Update the sample.', risk: 'external',
    input: z.strictObject({}), output: z.null(), apply: () => null,
  } as const;
  assert.throws(() => registry.register(command(spec)), /sample\.write.*approval binding/u);
  assert.throws(() => registry.register(command({
    ...spec, approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: '  ' } },
  })), /sample\.write.*approval binding/u);
  assert.deepEqual(registry.allInfos(), []);
});

function boundCommand(readRevision: (actor: Caller, inputJson: string) => Promise<readonly Target[]>, apply: (targets?: readonly Target[]) => null = () => null) {
  return command({
    id: 'sample.bound', description: 'Update the reviewed sample.', risk: 'external', oncePerAgentTurn: true,
    approvalBinding: { definitionVersion: '1', freshness: { kind: 'revision', readRevision } },
    input: z.strictObject({ b: z.number(), a: z.number() }), output: z.null(), apply: (_, __, targets) => apply(targets),
  });
}

function registryWithApproval(approve: () => Promise<boolean>) {
  return new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {}, approve });
}

test('readers see canonical input and stable actor and target triples are order independent', async () => {
  const first = { kind: 'sample', id: 'first', version: '1' };
  const second = { kind: 'sample', id: 'second', version: '2' };
  let targets = [first, second, first];
  let operation: string | undefined;
  const registry = registryWithApproval(async () => { targets = [second, first]; return true; });
  registry.register(boundCommand(async ({ actor, operationId }, inputJson) => {
    assert.equal(actor, 'agent');
    assert.equal(inputJson, '{"a":1,"b":2}');
    assert.ok(operationId);
    operation ??= operationId;
    assert.equal(operationId, operation);
    return targets;
  }, (reviewed) => {
    assert.deepEqual(reviewed, [first, second]);
    assert.ok(Object.isFrozen(reviewed));
    assert.ok(reviewed?.every(Object.isFrozen));
    return null;
  }));
  assert.equal(await registry.invoke('sample.bound', { b: 2, a: 1 }, agent), null);
});

test('replacing a target at the same version retires approval and the next invocation asks again', async () => {
  let id = 'first';
  let prompts = 0;
  let writes = 0;
  const registry = registryWithApproval(async () => {
    if (++prompts === 1) id = 'replacement';
    return true;
  });
  registry.register(boundCommand(async () => [{ kind: 'sample', id, version: '1' }], () => { writes++; return null; }));
  await assert.rejects(registry.invoke('sample.bound', { a: 1, b: 2 }, agent), { code: CHANGED });
  assert.equal(writes, 0);
  await registry.invoke('sample.bound', { a: 1, b: 2 }, agent);
  assert.equal(writes, 1);
  assert.equal(prompts, 2);
});

test('a definition change invalidates an accepted approval', async () => {
  const definition = boundCommand(async () => [], () => assert.fail('A stale approval cannot apply.'));
  const registry = registryWithApproval(async () => {
    definition.approvalBinding = { ...definition.approvalBinding!, definitionVersion: '2' };
    return true;
  });
  registry.register(definition);
  await assert.rejects(registry.invoke('sample.bound', { a: 1, b: 2 }, agent), { code: CHANGED });
});

for (const failAfterAcceptance of [false, true]) {
  test(`a revision read error ${failAfterAcceptance ? 'after acceptance' : 'before prompting'} denies execution`, async () => {
    let prompted = false;
    const registry = registryWithApproval(async () => { prompted = true; return true; });
    registry.register(boundCommand(async () => {
      if (prompted === failAfterAcceptance) throw new Error('Reader unavailable');
      return [];
    }, () => assert.fail('A failed revision read cannot apply.')));
    await assert.rejects(registry.invoke('sample.bound', { a: 1, b: 2 }, agent), { code: CHANGED });
    assert.equal(prompted, failAfterAcceptance);
  });
}

test('a command refusal survives the initial snapshot, while the same refusal after approval is CHANGED', async () => {
  const refusal = new CommandRefusal('HUMAN_REQUIRED');
  let blocked = true;
  let prompts = 0;
  const registry = registryWithApproval(async () => {
    prompts++;
    blocked = true;
    return true;
  });
  registry.register(boundCommand(async () => {
    if (blocked) throw refusal;
    return [{ kind: 'sample', id: 'reviewed', version: '1' }];
  }, () => assert.fail('A refused command cannot apply.')));
  const input = { a: 1, b: 2 };

  await assert.rejects(registry.invoke('sample.bound', input, agent), (error) => error === refusal);
  assert.equal(prompts, 0);
  blocked = false;
  await assert.rejects(registry.invoke('sample.bound', input, { ...agent, turn: 'retry' }), { code: CHANGED });
  assert.equal(prompts, 1);
});
