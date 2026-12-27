import { migrateAppStorage } from '../app-storage-migrations.ts';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createChatApprovalCards } from '@difm/chat/adapters';
import { CHANGED, revisionBinding, trashingInverse } from '@difm/commands';
import { registerActivityHistory } from '@difm/admin/tools';
import type { ApprovalProposal, CommandCaller } from '@difm/contracts';
import { z } from 'zod';
import { command, createDesktopCommands } from './service.ts';

type ApprovalAnswer = { decision: 'confirm' | 'cancel' } | { selected: string[] };

async function answerReview(reviews: ReturnType<typeof createChatApprovalCards>, conversationId: string, runId: string, answer: ApprovalAnswer) {
  await new Promise<void>((resolve) => setImmediate(resolve));
  const pending = reviews.pendingForRun(runId);
  assert.ok(pending, 'A card must await a new decision');
  reviews.answer({ conversationId, answer: { __exchangeId: pending.__exchangeId, ...answer } });
}

async function undoFixture(t: TestContext, actor: CommandCaller['actor'] = 'agent', beforeUndo?: () => Promise<void>) {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  t.after(() => db.close());
  const visible = new Set<string>();
  const reviews = createChatApprovalCards();
  const cards: ApprovalProposal[] = [];
  const scope = 'test chat';
  const controller = new AbortController();
  const signal = controller.signal;
  t.after(() => controller.abort());
  const turn = { owner: 'app', threadId: scope, runId: 'run', daemonRunId: 'run', messageId: 'reply', lifetime: signal,
    terminal: false, approvalOpened: () => {}, approvalClosed: () => {} };
  const ask = (proposal: ApprovalProposal) => reviews.ask({ turn, proposal, record: () => {} });
  const { registry } = createDesktopCommands({
    db, changed: () => {},
    runOperation: async (id, work) => {
      if (id === 'commands.undo') await beforeUndo?.();
      return work();
    },
    approve: async ({ proposal }) => {
      assert.ok(proposal);
      cards.push(proposal);
      return ask(proposal);
    },
  });
  registerActivityHistory({ now: () => 0, registry, list: () => assert.fail('Unexpected history read.'),
    listForChat: async () => ({ rows: [] }), redactTool: (id) => id });
  registry.register(command({
    id: 'sample.create', description: 'Create a sample item.', risk: 'local-reversible',
    input: z.object({ name: z.string() }), output: z.string(),
    apply: ({ name }) => { visible.add(name); return name; },
    inverse: () => (name) => trashingInverse(name, () => { visible.delete(name); }),
  }));
  const identity = actor === 'agent'
    ? { actor, origin: 'ai-run' } as const
    : { actor, origin: 'renderer' } as const;
  const caller: CommandCaller = { ...identity, scope, turn: 'undo',
    signal, historyAccess: () => true };
  return {
    cards, visible, registry, caller,
    pending: reviews.pending,
    approve: (answer: ApprovalAnswer) => answerReview(reviews, scope, turn.daemonRunId, answer),
    approveChecklist: (tool = 'undo.apply', target = {}) => ask({ signal, descriptor: { id: 'chat.reviewActions' }, batch: {
      actions: [{ tool, target, recommended: true }], accepted: () => {},
    } }),
    create: (name: string, turn: string) => registry.invoke('sample.create', { name }, { ...caller, turn }),
    undo: () => registry.invoke('undo.apply', {}, caller),
  };
}

test('a checklist grant for one undo cannot approve undoing a different item', async (t) => {
  const { approve, approveChecklist, create, undo, visible } = await undoFixture(t);
  await create('First item', 'first');
  const first = undo();
  await approve({ decision: 'confirm' });
  await first;
  const checklist = approveChecklist();
  await approve({ selected: ['action-0'] });
  assert.equal(await checklist, true);
  await create('Second item', 'second');
  const second = undo();
  await approve({ decision: 'confirm' });
  await second;
  assert.deepEqual([...visible], []);
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

for (const actor of ['agent', 'user'] as const) {
  test(`an empty undo plan cannot pick up a concurrent create for the ${actor}`, async (t) => {
    const started = deferred();
    const resume = deferred();
    const { cards, create, undo, visible } = await undoFixture(t, actor, () => {
      started.resolve();
      return resume.promise;
    });
    const refused = assert.rejects(undo(), { code: CHANGED });
    await started.promise;
    await create('New item', 'create');
    resume.resolve();
    await refused;
    assert.deepEqual([...visible], ['New item']);
    assert.equal(cards.length, 0);
    if (actor === 'user') {
      await undo();
      assert.deepEqual([...visible], []);
      assert.equal(cards.length, 0);
    }
  });
}

test('a checklist grant still approves the exact input of a fixed-target write', async (t) => {
  const { registry, caller, approve, approveChecklist, pending } = await undoFixture(t);
  const input = z.strictObject({ id: z.string() });
  const tool = 'sample.confirm';
  registry.register(command({
    id: tool, description: 'Confirm a named item.', input, output: z.string(), risk: 'external',
    approvalBinding: revisionBinding('1', tool, input, () => '1', 'input'),
    apply: ({ id }) => id,
  }));
  const target = { id: 'fixed target' };
  const checklist = approveChecklist(tool, target);
  await approve({ selected: ['action-0'] });
  assert.equal(await checklist, true);
  const invocation = registry.invoke(tool, target, caller);
  await new Promise<void>((resolve) => setImmediate(resolve));
  const card = pending();
  if (card) {
    await approve({ decision: 'cancel' });
    await assert.rejects(invocation);
  }
  assert.equal(card, undefined);
  assert.equal(await invocation, target.id);
});

test('one undo card names both creations and one answer reverts the whole turn', { timeout: 2_000 }, async (t) => {
  const { approve, cards, create, pending, undo, visible } = await undoFixture(t);
  await create('First draft', 'create-both');
  await create('Second draft', 'create-both');
  const invocation = undo();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(cards.length, 1);
  assert.ok(pending());
  assert.deepEqual([...visible], ['First draft', 'Second draft']);
  const review = cards[0]?.details?.find(({ label }) => label === 'Review')?.value;
  assert.match(String(review), /Second draft\nFirst draft/u);

  await approve({ decision: 'confirm' });
  assert.deepEqual(await invocation, {
    turn: 'create-both', undone: ['sample.create', 'sample.create'], skipped: [],
  });
  assert.deepEqual([...visible], []);
  assert.deepEqual(await undo(), { turn: null, undone: [], skipped: [] });
  assert.equal(cards.length, 1);
  assert.equal(pending(), undefined);
});
