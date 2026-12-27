import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { CommandRegistry, type Caller } from '@difm/commands';
import { createGoalChecks, type CheckPorts } from './checks.ts';
import { createGoalEngine, type EnginePorts } from './engine.ts';
import { GoalRefusal } from '../../core/goal-refusal.ts';
import { registerGoalCommands } from '../../tools/goals.ts';
import { goalsDdl } from './testing/goals-ddl.ts';
import { createGoalStore } from './store.ts';

const taskId = '00000000-0000-4000-8000-000000000001';
const task = { kind: 'task' as const, taskId };
const cmdCheck = { kind: 'command' as const, commandId: 'pdf.signing_state', input: {}, expect: { path: 'signedCopy', op: 'truthy' as const }, label: 'Signed' };

function setup(over: { facts?: () => { status: string; steps: { state: string }[]; drafts: { state: string }[] } | null; pending?: EnginePorts['pendingApproval']; describe?: CheckPorts['describe']; invoke?: CheckPorts['invoke']; running?: EnginePorts['runningTaskAttempt']; interrupted?: EnginePorts['interruptedTaskAttempt']; taskWaiting?: EnginePorts['taskWaiting']; notify?: EnginePorts['notify'] } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(goalsDdl);
  let clock = 1_000;
  let n = 0;
  const launches: { attemptNo: number; prompt: string }[] = [];
  const callers: unknown[] = [];
  const store = createGoalStore({ db, now: () => clock });
  const checks = createGoalChecks({ task: over.facts ?? (() => ({ status: 'new', steps: [{ state: 'todo' }], drafts: [] })),
    describe: over.describe ?? (() => ({ risk: 'read' })), invoke: over.invoke ?? (async (_id, _input, creator) => { callers.push(creator); return { signedCopy: null }; }) });
  const engine = createGoalEngine({ store, checks, now: () => clock, newId: () => `00000000-0000-4000-8000-0000000001${String(++n).padStart(2, '0')}`, changed: () => {},
    ...(over.interrupted && { interruptedTaskAttempt: over.interrupted }),
    ...(over.taskWaiting && { taskWaiting: over.taskWaiting }), ...(over.notify && { notify: over.notify }),
    pendingApproval: over.pending ?? (() => null), subjectExists: () => true, runningTaskAttempt: over.running ?? (() => 'attempt-1'), timeoutMs: 50,
    launch: { task: async ({ attemptNo, prompt }) => { launches.push({ attemptNo, prompt }); return { taskAttemptId: `attempt-${attemptNo}` }; } } });
  return { db, engine, store, launches, callers, tick: (ms: number) => { clock += ms; } };
}
const spec = (over: object = {}) => ({ subject: task, objective: 'Finish it.', checks: [{ kind: 'task.steps_done' as const, taskId }], maxAttempts: 3, ...over });

test('exhausted budget gives exactly two continuations, and resume adds one more', async () => {
  const { engine, launches } = setup();
  const { id } = engine.set(spec(), { caller: 'agent', scope: 's' });
  await engine.evaluate(id, { attemptNo: 1 });
  await engine.evaluate(id, { attemptNo: 2 });
  let view = await engine.evaluate(id, { attemptNo: 3 });
  assert.equal(launches.length, 2);
  assert.deepEqual([view.state, view.stopReason, view.attemptsUsed], ['exhausted', 'exhausted', 3]);
  assert.match(launches[0]!.prompt, /^Goal follow-up 2\/3\. Not done yet: 0 of 1 steps done\.$/);
  view = await engine.resume(id, { addAttempts: 1, expectedRevision: view.revision });
  assert.equal(launches.length, 3);
  assert.equal(view.state, 'continuing');
});

test('duplicate wakeups reserve and launch once', async () => {
  const { engine, launches } = setup();
  const { id } = engine.set(spec(), { caller: 'agent', scope: 's' });
  await Promise.all([engine.evaluate(id, { attemptNo: 1 }), engine.evaluate(id, { attemptNo: 1 })]);
  assert.equal(launches.length, 1);
  assert.equal(engine.view(id).attemptsUsed, 2);
});

test('restart: recover launches a reserved attempt exactly once', async () => {
  let running: string | undefined;
  const ctx = setup({ running: () => running });
  const { engine, store, launches } = ctx;
  const { id } = engine.set(spec(), { caller: 'agent', scope: 's' });
  const goal = store.get(id)!;
  store.update(goal, { state: 'continuing', attemptsUsed: 2 });
  store.reserve(id, 2);
  running = 'busy';
  await engine.recover();
  assert.equal(launches.length, 0);
  running = undefined;
  await engine.recover();
  await engine.recover();
  assert.equal(launches.length, 1);
});

test('restart blocks a reserved continuation when its task has an interrupted run', async () => {
  const notices: string[] = [];
  const { engine, store, launches } = setup({ running: () => undefined, interrupted: () => 'attempt-2', notify: ({ reason }) => notices.push(reason) });
  const { id } = engine.set(spec(), { caller: 'agent', scope: 's' });
  store.update(store.get(id)!, { state: 'continuing', attemptsUsed: 2 });
  store.reserve(id, 2);
  store.linkTaskAttempt(id, 2, 'attempt-2');
  await engine.recover();
  await engine.recover();
  assert.equal(launches.length, 0);
  const view = engine.view(id);
  assert.equal(view.stopReason, 'blocked:uncertain-write');
  assert.equal(view.attempts.at(-1)?.outcome, 'interrupted');
  assert.deepEqual(notices, ['blocked:uncertain-write']);
});

test('interrupting a live task goal does not launch its next attempt', () => {
  const { engine, launches } = setup();
  const { id } = engine.set(spec(), { caller: 'agent', scope: 's' });
  engine.interruptTask(taskId, 'attempt-1');
  assert.equal(engine.view(id).stopReason, 'blocked:uncertain-write');
  assert.equal(launches.length, 0);
});

test('stale evidence is stored but changes nothing', async () => {
  const { engine, store } = setup();
  const { id } = engine.set(spec(), { caller: 'agent', scope: 's' });
  await engine.evaluate(id, { attemptNo: 1 });
  const before = engine.view(id);
  await engine.evaluate(id, { attemptNo: 1 });
  const after = engine.view(id);
  assert.deepEqual([after.revision, after.attemptsUsed], [before.revision, before.attemptsUsed]);
  assert.ok(store.checks(id).some(({ attemptNo }) => attemptNo === 1));
});

test('pending approval blocks without spending budget, and resume continues', async () => {
  let pending: 'approval' | null = 'approval';
  const { engine, launches } = setup({ pending: () => pending });
  const { id } = engine.set(spec(), { caller: 'agent', scope: 's' });
  let view = await engine.evaluate(id, { attemptNo: 1 });
  assert.deepEqual([view.state, view.stopReason, view.attemptsUsed], ['blocked', 'blocked:approval', 1]);
  pending = null;
  view = await engine.resume(id, { addAttempts: 0, expectedRevision: view.revision });
  assert.equal(launches.length, 1);
  assert.equal(view.attemptsUsed, 2);
});

test('unavailable and timed-out checks block without spending budget', async () => {
  const slow = setup({ invoke: () => new Promise(() => {}) });
  const a = slow.engine.set(spec({ subject: { kind: 'chat', conversationId: 'c1' }, checks: [cmdCheck] }), { caller: 'agent', scope: 's' });
  assert.equal((await slow.engine.evaluate(a.id, { attemptNo: 1 })).stopReason, 'blocked:check-unavailable');
  let risk = 'read';
  const flip = setup({ describe: () => ({ risk }) });
  const b = flip.engine.set(spec({ checks: [cmdCheck] }), { caller: 'agent', scope: 's' });
  risk = 'external';
  const view = await flip.engine.evaluate(b.id, { attemptNo: 1 });
  assert.deepEqual([view.stopReason, view.attemptsUsed], ['blocked:check-unavailable', 1]);
});

test('set refuses non-read, uiOnly and unknown commands', () => {
  for (const describe of [() => ({ risk: 'external' }), () => ({ risk: 'read', uiOnly: true }), () => ({ risk: 'read', background: true }), () => null]) {
    const { engine } = setup({ describe });
    assert.throws(() => engine.set(spec({ checks: [cmdCheck] }), { caller: 'agent', scope: 's' }), GoalRefusal);
  }
});

test('deadline stops the goal', async () => {
  const { engine, tick } = setup();
  const { id } = engine.set(spec({ deadline: 5_000 }), { caller: 'agent', scope: 's' });
  tick(10_000);
  const view = await engine.evaluate(id, { attemptNo: 1 });
  assert.deepEqual([view.state, view.stopReason], ['exhausted', 'deadline']);
});

test('one live goal per subject unless expectedRevision matches', () => {
  const { engine } = setup();
  const first = engine.set(spec(), { caller: 'agent', scope: 's' });
  assert.throws(() => engine.set(spec(), { caller: 'agent', scope: 's' }), /already has a goal/);
  assert.throws(() => engine.set(spec(), { caller: 'agent', scope: 's', expectedRevision: 99 }), GoalRefusal);
  const second = engine.set(spec(), { caller: 'agent', scope: 's', expectedRevision: first.revision });
  assert.equal(engine.view(first.id).state, 'cancelled');
  assert.equal(engine.view(second.id).state, 'active');
});

test('chat claim has one winner and an unclaimed follow-up becomes blocked:no-window', async () => {
  const { engine, tick } = setup();
  const chat = { kind: 'chat' as const, conversationId: 'c1' };
  const a = engine.set(spec({ subject: chat }), { caller: 'agent', scope: 's' });
  await engine.evaluate(a.id, { attemptNo: 1 });
  const first = engine.claimContinuation(a.id, 2, 'w1');
  const second = engine.claimContinuation(a.id, 2, 'w2');
  assert.deepEqual([first.won, second.won], [true, false]);
  assert.match((first as { prompt: string }).prompt, /^Goal follow-up 2\/3: Finish it\./);
  const other = { kind: 'chat' as const, conversationId: 'c2' };
  const b = engine.set(spec({ subject: other }), { caller: 'agent', scope: 's' });
  await engine.evaluate(b.id, { attemptNo: 1 });
  tick(61_000);
  engine.expireUnclaimed();
  assert.equal(engine.view(b.id).stopReason, 'blocked:no-window');
});

test('command checks run with the creator scope', async () => {
  const { engine, callers } = setup();
  const chat = { kind: 'chat' as const, conversationId: 'c1' };
  const { id } = engine.set(spec({ subject: chat, checks: [cmdCheck] }), { caller: 'agent', scope: 'chat-scope-1' });
  await engine.evaluate(id, { attemptNo: 1 });
  assert.deepEqual(callers, [{ goalId: id, scope: 'chat-scope-1', subject: chat }]);
});

test('user-confirms blocks until Mark done, then the goal is met', async () => {
  const { engine } = setup();
  const { id } = engine.set(spec({ checks: [{ kind: 'user-confirms', label: 'Looks right' }] }), { caller: 'agent', scope: 's' });
  const blocked = await engine.evaluate(id, { attemptNo: 1 });
  assert.equal(blocked.stopReason, 'blocked:needs-person');
  const done = await engine.markDone(id, 0);
  assert.equal(done.state, 'met');
});

test('a reserved task goal waits until the runner reports a live attempt', () => {
  let running: string | undefined;
  const { engine } = setup({ running: () => running });
  const goal = engine.set(spec(), { caller: 'user', scope: 's' });
  assert.equal(goal.running, false);
  running = 'attempt-1';
  assert.equal(engine.view(goal.id).running, true);
  running = undefined;
  assert.equal(engine.view(goal.id).running, false);
});

test('only current blocked or exhausted goals ask for approval to add tries', () => {
  const { engine, store } = setup();
  const goal = engine.set(spec(), { caller: 'agent', scope: 's' });
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;
  registerGoalCommands({ engine, readCommands: () => [], registry: { register(command) {
    if (command.info.id !== 'goal.resume') return;
    const prepare = (expectedRevision: number) => command.prepare({ goalId: goal.id, expectedRevision, addAttempts: 1 }, caller);
    assert.throws(() => prepare(goal.revision), /still running/u);
    for (const state of ['blocked', 'exhausted', 'cancelled', 'met'] as const) {
      const row = store.get(goal.id);
      assert.ok(row);
      store.update(row, { state, stopReason: null });
      const { revision } = engine.view(goal.id);
      assert.throws(() => prepare(row.revision), /changed/u);
      if (state === 'blocked' || state === 'exhausted') assert.equal(prepare(revision).risk, 'external');
      else assert.throws(() => prepare(revision), /finished/u);
    }
  } } });
});

test('adding tries to an exhausted task goal requests external approval before launching the engine', async (t) => {
  const { db, engine, launches } = setup();
  t.after(() => db.close());
  const { id } = engine.set(spec({ maxAttempts: 1 }), { caller: 'agent', scope: 's' });
  const view = await engine.evaluate(id, { attemptNo: 1 });
  assert.equal(view.state, 'exhausted');
  let approved = false;
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ command, risk, refused }) => {
      assert.equal(command, 'goal.resume');
      assert.equal(risk, 'external');
      assert.deepEqual(launches, []);
      if (!approved) refused?.('declined');
      return approved;
    } });
  registerGoalCommands({ registry, engine, readCommands: () => [] });
  const caller = { actor: 'agent', origin: 'ai-run', scope: 's', turn: 'resume' } as const;
  const input = { goalId: id, expectedRevision: view.revision, addAttempts: 1 };
  await assert.rejects(registry.invoke('goal.resume', input, caller), { status: 'declined' });
  assert.deepEqual(engine.view(id), view);
  assert.deepEqual(launches, []);
  approved = true;
  await registry.invoke('goal.resume', input, caller);
  assert.deepEqual(launches.map(({ attemptNo }) => attemptNo), [2]);
});

test('startup leaves a current goal alone when only an older task attempt was interrupted', async () => {
  const { engine } = setup({ running: () => undefined, interrupted: () => 'older' });
  const goal = engine.set(spec(), { caller: 'user', scope: 's' });
  engine.startTask(taskId, 'current');
  await engine.recover();
  assert.equal(engine.view(goal.id).state, 'active');
});

test('a task goal waits for prerequisites before reserving a continuation', async () => {
  let waiting = true;
  const { engine, launches } = setup({ taskWaiting: () => waiting });
  const { id } = engine.set(spec(), { caller: 'user', scope: 's' });
  const blocked = await engine.evaluate(id, { attemptNo: 1 });
  assert.equal(blocked.stopReason, 'blocked:prerequisites');
  assert.equal(blocked.attemptsUsed, 1);
  assert.equal(blocked.attempts.length, 1);
  assert.deepEqual(launches, []);
  waiting = false;
  await engine.resume(id, { addAttempts: 0, expectedRevision: blocked.revision });
  assert.equal(launches.length, 1);
});

test('resuming an interrupted goal with zero extra tries binds assistant approval to the revision', async () => {
  const { engine, store, launches } = setup();
  const { id } = engine.set(spec(), { caller: 'user', scope: 's' });
  engine.interruptTask(taskId, 'attempt-1');
  let approvals = 0;
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async () => {
      approvals += 1;
      const goal = store.get(id)!;
      store.update(goal, { state: goal.state, stopReason: goal.stopReason });
      return true;
    } });
  registerGoalCommands({ registry, engine, readCommands: () => [] });
  const input = { goalId: id, expectedRevision: engine.view(id).revision };
  await assert.rejects(registry.invoke('goal.resume', input, { actor: 'agent', origin: 'ai-run', scope: 's', turn: 'resume' }), /changed/iu);
  assert.equal(approvals, 1);
  assert.deepEqual(launches, []);
  await registry.invoke('goal.resume', { ...input, expectedRevision: engine.view(id).revision },
    { actor: 'user', origin: 'renderer', scope: 's', turn: 'resume-direct' });
  assert.equal(approvals, 1);
  assert.equal(launches.length, 1);
});
