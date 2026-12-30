import { migrateAppStorage } from '../app-storage-migrations.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { registerChatCommands } from '@difm/chat/tools';
import { approvalTool } from '@difm/contracts';
import { SURFACE_EXCHANGE_ID_PARAM } from '@jini-ai/core';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { createChatApprovalCards } from '../composition/bridges/chat-adapters.ts';
import { bindCommandSurface } from './mcp.ts';
import { createDesktopCommands, userCall } from './service.ts';

async function setup(t: TestContext, testAgentSelfApprove?: boolean) {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  const abort = new AbortController();
  const commands = createDesktopCommands({ db, changed: () => {}, testAgentSelfApprove });
  t.after(() => { abort.abort(); commands.close(); db.close(); });
  const { registry } = commands;
  const cards = createChatApprovalCards();
  const runId = 'agent-run';
  const conversationId = 'fixture-chat';
  const agent = { actor: 'agent', origin: 'ai-run', scope: conversationId, turn: runId } as const;
  registerChatCommands({
    registry, testAgentSelfApprove, ready: Promise.resolve({}),
    conversations: { list: () => [], create: () => assert.fail('Unexpected create'), rename: () => {} },
    chat: { answerApproval: cards.answer, answerApprovalForRun: cards.answerForRun, pendingApproval: cards.pending, pendingApprovalForRun: cards.pendingForRun, load: async () => [] },
  });
  const surface = bindCommandSurface({ registry, keywords: () => ({}),
    scopeOf: () => ({ libraryChatId: conversationId, toolProfile: 'full', externalWritesAllowed: true }) });
  const call = (name: string, input: unknown) => surface.executeTool({
    runId, commit: (data, signal) => surface.bridge.handler({
      executionId: randomUUID(), principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: runId },
      input: data, signal: signal ?? abort.signal,
    }),
  }, { name, input });
  const openChatCard = async () => {
    let recordCard!: (card: unknown) => void;
    const opened = new Promise<unknown>((resolve) => { recordCard = resolve; });
    const decision = cards.ask({
      turn: { owner: 'app', threadId: conversationId, runId: 'rendered-run', daemonRunId: runId, messageId: 'reply',
        lifetime: abort.signal, terminal: false, approvalOpened: recordCard, approvalClosed: () => {} },
      proposal: { descriptor: { id: 'fixture.spend' }, signal: abort.signal }, record: () => {},
    });
    const card = parseUIResource({ value: await opened });
    assert.ok(card);
    const exchangeId = /"__exchangeId"\s*:\s*"([a-f0-9-]+)"/u.exec(card.resource.text)?.[1];
    assert.ok(exchangeId);
    return { decision, input: { conversationId, answer: { [SURFACE_EXCHANGE_ID_PARAM]: exchangeId, decision: 'confirm' as const } } };
  };
  return { commands, registry, agent, call, openChatCard, abort };
}

test('default approval cards render and wait for the owner', async (t) => {
  const { agent, call, openChatCard, registry, commands, abort } = await setup(t);
  const { input, decision } = await openChatCard();
  assert.equal((await call('describe_tool', { id: approvalTool })).isError, true);
  assert.ok(!Object.hasOwn(await registry.invoke('chat.pendingApproval', {}, agent) as object, SURFACE_EXCHANGE_ID_PARAM));
  await assert.rejects(registry.invoke(approvalTool, input, agent), { code: 'HUMAN_REQUIRED' });
  await registry.invoke(approvalTool, input, userCall());
  assert.equal(await decision, true);

  const pending = commands.confirm({ title: 'Workspace approval', message: 'Review', detail: 'Fixture approval', daemonRunId: agent.turn, signal: abort.signal });
  const id = commands.state().approvals[0]!.id;
  assert.equal((await call('describe_tool', { id: 'commands.answer' })).isError, true);
  await assert.rejects(registry.invoke('commands.answer', { id, approved: true }, agent), { code: 'HUMAN_REQUIRED' });
  await registry.invoke('commands.answer', { id, approved: false }, userCall());
  assert.equal(await pending, false);
});

test('the test switch exposes approval response tools for the requesting run', async (t) => {
  const { call, openChatCard, commands, agent, registry, abort } = await setup(t, true);
  const { input, decision } = await openChatCard();
  await assert.rejects(registry.invoke(approvalTool, input, { ...agent, turn: 'another-run' }), /no longer available/u);
  assert.equal((await call('describe_tool', { id: approvalTool })).isError, undefined);
  assert.match(JSON.stringify(await registry.invoke('chat.pendingApproval', {}, agent)), new RegExp(input.answer[SURFACE_EXCHANGE_ID_PARAM], 'u'));
  assert.equal((await call('execute_delegated_tool', { toolId: approvalTool, input })).isError, undefined);
  assert.equal(await decision, true);

  const pending = commands.confirm({ title: 'Workspace approval', message: 'Review', detail: 'Fixture approval', daemonRunId: agent.turn, signal: abort.signal });
  const id = commands.state().approvals[0]!.id;
  assert.deepEqual(await registry.invoke('commands.pendingApproval', {}, agent), [{ id, command: 'Workspace approval' }]);
  await assert.rejects(registry.invoke('commands.answer', { id, approved: true }, { ...agent, turn: 'another-run' }), { code: 'INPUT' });
  assert.equal((await call('execute_delegated_tool', { toolId: 'commands.answer', input: { id, approved: true } })).isError, undefined);
  assert.equal(await pending, true);
});
