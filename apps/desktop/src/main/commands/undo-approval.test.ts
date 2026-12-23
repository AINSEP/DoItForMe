import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createChatApprovalCards } from '@difm/chat/adapters';
import { trashingInverse } from '@difm/commands';
import { registerActivityHistory } from '@difm/admin/tools';
import type { ApprovalProposal, CommandCaller } from '@difm/contracts';
import { z } from 'zod';
import { command, createDesktopCommands } from './service.ts';

function undoFixture(t: TestContext) {
  const db = new DatabaseSync(':memory:');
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
  const { registry } = createDesktopCommands({ db, changed: () => {}, approve: async ({ proposal }) => {
    assert.ok(proposal);
    cards.push(proposal);
    return ask(proposal);
  } });
  registerActivityHistory({ registry, list: () => assert.fail('Unexpected history read.'),
    listForChat: async () => ({ rows: [] }), redactTool: (id) => id });
  registry.register(command({
    id: 'sample.create', description: 'Create a sample item.', risk: 'local-reversible',
    input: z.object({ name: z.string() }), output: z.string(),
    apply: ({ name }) => { visible.add(name); return name; },
    inverse: () => (name) => trashingInverse(name, () => { visible.delete(name); }),
  }));
  const caller: CommandCaller = { actor: 'agent', origin: 'ai-run', scope, turn: 'undo',
    signal, historyAccess: () => true };
  return {
    cards, visible,
    approve: async (answer: { decision: 'confirm' } | { selected: string[] }) => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      const pending = reviews.pendingForRun(turn.daemonRunId);
      assert.ok(pending, 'A card must await a new decision');
      reviews.answer({ conversationId: scope, answer: { __exchangeId: pending.__exchangeId, ...answer } });
    },
    approveChecklist: () => ask({ signal, descriptor: { id: 'chat.reviewActions' }, batch: {
      actions: [{ tool: 'undo.apply', target: {}, recommended: true }], accepted: () => {},
    } }),
    create: (name: string, turn: string) => registry.invoke('sample.create', { name }, { ...caller, turn }),
    undo: () => registry.invoke('undo.apply', {}, caller),
  };
}

test('a checklist grant for one undo cannot approve undoing a different item', async (t) => {
  const { approve, approveChecklist, create, undo, visible } = undoFixture(t);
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
