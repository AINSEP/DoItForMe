import { migrateAppStorage } from '../app-storage-migrations.ts';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { SURFACE_EXCHANGE_ID_PARAM } from '@jini-ai/core';
import { approvalAnswer, type CommandCaller } from '@difm/contracts';
import { z } from 'zod';
import { createChatApprovalCards } from '../composition/bridges/chat-adapters.ts';
import { command, createDesktopCommands } from './service.ts';

test('a second command while a card is open runs nothing and is not reported as declined', { timeout: 3000 }, async (t) => {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  t.after(() => db.close());
  const cards = createChatApprovalCards();
  let opened = () => {};
  const cardOpen = new Promise<void>((resolve) => { opened = resolve; });
  const lifetime = new AbortController();
  // A failing assertion must still close the open card, or its timer keeps the test running.
  t.after(() => lifetime.abort());
  const { signal } = lifetime;
  const turn = { owner: 'app' as const, threadId: 'chat', runId: 'run', messageId: 'reply', lifetime: signal,
    terminal: false, approvalOpened: () => opened(), approvalClosed: () => {} };
  const { registry } = createDesktopCommands({ db, changed: () => {},
    approve: ({ proposal, daemonRunId }) => cards.ask({ turn: { ...turn, daemonRunId }, proposal: proposal!, record: () => {} }) });
  const sent: string[] = [];
  registry.register(command({ id: 'sample.send', description: 'Send a sample.', risk: 'external',
    approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: 'The fixture only records calls.' } },
    input: z.strictObject({ name: z.string() }), output: z.null(), apply: ({ name }) => { sent.push(name); return null; } }));
  const decisions: unknown[] = [];
  const caller: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: 'run', signal,
    tool: { options: { onApprovalStateChange: (state: { pending: boolean; decision?: string }) => { if (!state.pending) decisions.push(state.decision); } } } as never };
  const first = registry.invoke('sample.send', { name: 'first' }, caller);
  await cardOpen;
  await assert.rejects(registry.invoke('sample.send', { name: 'second' }, caller), /still waiting.*Nobody declined/u);
  assert.deepEqual([sent, decisions], [[], ['abandoned']]);
  const { [SURFACE_EXCHANGE_ID_PARAM]: exchange } = cards.pendingForRun('run')!;
  cards.answer(approvalAnswer.parse({ conversationId: 'chat', answer: { [SURFACE_EXCHANGE_ID_PARAM]: exchange, decision: 'confirm' } }));
  await first;
  assert.deepEqual([sent, decisions], [['first'], ['abandoned', 'approved']]);
});
