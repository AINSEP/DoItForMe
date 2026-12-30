import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';
import { SURFACE_EXCHANGE_ID_PARAM } from '@jini-ai/core';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { approvalAnswer, type AskChatApproval } from '@difm/contracts';
import { ChatSession } from './chat-session.ts';
import { createChatAgUiApprovals } from './chat-ag-ui-approvals.ts';
import type { ChatAgUiTurn } from './chat-ag-ui-turn.ts';

type Finish = Parameters<ChatAgUiTurn<string, string>['finish']>[0];
type Run = { threadId: string; signal: AbortSignal; finish: (result: Finish) => void; ask?: AskChatApproval };

function setup() {
  const runs: Run[] = [];
  const session = new ChatSession<string, string>({
    approvals: createChatAgUiApprovals(),
    ports: {
      history: { loadMessages: async () => [] },
      selection: { read: () => ({ agentId: 'claude', model: 'opus' }) },
      execute: ({ turn, signal, ask }) => new Promise<Finish>((resolve) => {
        runs.push({ threadId: turn.threadId, signal, finish: resolve, ask });
      }),
    },
  });
  return { session, runs };
}

function runInput(threadId: string, runId: string): RunAgentInput {
  return {
    threadId, runId, state: null, tools: [], context: [],
    messages: [{ id: 'message-1', role: 'user', content: 'Hello' }], forwardedProps: {},
  };
}

async function waitFor<T>(read: () => T | undefined): Promise<T> {
  while (true) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
}

function exchangeId(events: readonly AGUIEvent[]) {
  for (const event of events) {
    if (event.type !== EventType.CUSTOM) continue;
    const text = parseUIResource({ value: event.value })?.resource.text ?? '';
    const id = new RegExp(`"${SURFACE_EXCHANGE_ID_PARAM}"\\s*:\\s*"([a-f0-9-]+)"`, 'u').exec(text)?.[1];
    if (id) return id;
  }
}

test('runs in different conversations are active at the same time through ChatSession', { timeout: 2000 }, async () => {
  const { session, runs } = setup();
  const detachA = session.open({ raw: runInput('chat-a', 'run-a'), owner: 'app', sink: () => {} });
  const detachB = session.open({ raw: runInput('chat-b', 'run-b'), owner: 'app', sink: () => {} });
  assert.deepEqual(runs.map(({ threadId }) => threadId), ['chat-a', 'chat-b']);
  assert.throws(() => session.open({ raw: runInput('chat-a', 'run-a-2'), owner: 'app', sink: () => {} }),
    /still finishing the previous reply/u);
  const stopped = session.stop({ runId: 'run-a', owner: 'app' });
  assert.equal(runs[0]!.signal.aborted, true);
  assert.equal(runs[1]!.signal.aborted, false);
  runs[0]!.finish({ status: 'canceled' });
  await stopped;
  runs[1]!.finish({ status: 'succeeded' });
  await new Promise<void>((resolve) => setImmediate(resolve));
  reattach(session, 'chat-b', 'run-b');
  reattach(session, 'chat-a', 'run-a');
  detachA();
  detachB();
});

function reattach(session: ChatSession<string, string>, threadId: string, runId: string) {
  assert.doesNotThrow(() => session.open({ raw: { ...runInput(threadId, runId + '-reattach'), parentRunId: runId }, owner: 'app', sink: () => {} }));
}

test('approval cards stay keyed by conversation across concurrent ChatSession runs', { timeout: 3000 }, async () => {
  const { session, runs } = setup();
  const eventsA: AGUIEvent[] = [];
  const eventsB: AGUIEvent[] = [];
  const detachA = session.open({ raw: runInput('chat-a', 'run-a'), owner: 'app', sink: (event) => eventsA.push(event) });
  const detachB = session.open({ raw: runInput('chat-b', 'run-b'), owner: 'app', sink: (event) => eventsB.push(event) });
  const signal = new AbortController().signal;
  const askingA = runs[0]!.ask!({ descriptor: { id: 'files.download' }, input: { id: 'a' }, signal });
  const askingB = runs[1]!.ask!({ descriptor: { id: 'files.download' }, input: { id: 'b' }, signal });
  const idA = await waitFor(() => exchangeId(eventsA));
  const idB = await waitFor(() => exchangeId(eventsB));
  assert.notEqual(idA, idB);
  assert.equal(session.pendingApproval('chat-a')?.conversationId, 'chat-a');
  assert.equal(session.pendingApproval('chat-b')?.conversationId, 'chat-b');
  assert.equal(session.pendingApprovalSummaries().length, 2);
  assert.throws(() => session.answerApproval(approvalAnswer.parse({ conversationId: 'chat-b', answer: { [SURFACE_EXCHANGE_ID_PARAM]: idA, decision: 'cancel' } })));
  session.answerApproval(approvalAnswer.parse({ conversationId: 'chat-a', answer: { [SURFACE_EXCHANGE_ID_PARAM]: idA, decision: 'cancel' } }));
  assert.equal(await askingA, false);
  assert.equal(session.pendingApproval('chat-a'), undefined);
  assert.equal(session.pendingApproval('chat-b')?.conversationId, 'chat-b');
  session.answerApproval(approvalAnswer.parse({ conversationId: 'chat-b', answer: { [SURFACE_EXCHANGE_ID_PARAM]: idB, decision: 'cancel' } }));
  assert.equal(await askingB, false);
  runs[0]!.finish({ status: 'succeeded' });
  runs[1]!.finish({ status: 'succeeded' });
  await new Promise<void>((resolve) => setImmediate(resolve));
  detachA();
  detachB();
});

test('a fifth chat waits until one of four replies ends', { timeout: 2000 }, async () => {
  const { session, runs } = setup();
  const start = (chat: string) => session.open({ raw: runInput('chat-' + chat, 'run-' + chat), owner: 'app', sink: () => {} });
  for (const chat of ['a', 'b', 'c', 'd']) start(chat);
  assert.throws(() => start('e'), /Four chats are already replying/u);
  const stopped = session.stop({ runId: 'run-a', owner: 'app' });
  runs[0]!.finish({ status: 'canceled' });
  await stopped;
  start('e');
  assert.equal(runs.length, 5);
  const reset = session.resetSession();
  assert.ok(runs.slice(1).every(({ signal }) => signal.aborted));
  for (const run of runs.slice(1)) run.finish({ status: 'canceled' });
  await reset;
});

test('a caller without a run ID is never matched to one of several chats', { timeout: 3000 }, async () => {
  const { session, runs } = setup();
  const events: AGUIEvent[] = [];
  session.open({ raw: runInput('chat-a', 'run-a'), owner: 'app', sink: () => {} });
  session.open({ raw: runInput('chat-b', 'run-b'), owner: 'app', sink: (event) => events.push(event) });
  const proposal = { descriptor: { id: 'files.download' }, signal: new AbortController().signal };
  assert.equal(session.approveActive(proposal), undefined);
  assert.equal(session.approveActive(proposal, 'another-run'), undefined);
  assert.throws(() => session.liveDocument({ type: 'read', token: crypto.randomUUID() }), /More than one chat/u);
  assert.equal(session.pendingApproval(), undefined);
  const asking = session.approveActive(proposal, 'run-b');
  assert.ok(asking);
  await waitFor(() => exchangeId(events));
  assert.equal(session.pendingApproval('chat-a'), undefined);
  assert.equal(session.pendingApproval('chat-b')?.conversationId, 'chat-b');
  const stopped = session.stop({ runId: 'run-b', owner: 'app' });
  assert.equal(await asking, false);
  assert.equal(runs[0]!.signal.aborted, false);
  runs[1]!.finish({ status: 'canceled' });
  await stopped;
  runs[0]!.finish({ status: 'succeeded' });
});

test('window close drains app answers and leaves an external caller running', { timeout: 2000 }, async () => {
  const { session, runs } = setup();
  assert.equal(session.stopAppRuns(), undefined);
  session.open({ raw: runInput('chat-a', 'run-a'), owner: 'app', sink: () => {} });
  session.open({ raw: runInput('chat-b', 'run-b'), owner: 'app', sink: () => {} });
  session.open({ raw: runInput('external', 'run-external'), owner: 'external', sink: () => {} });
  const draining = session.stopAppRuns();
  assert.ok(draining);
  assert.deepEqual(runs.map(({ signal }) => signal.aborted), [true, true, false]);
  runs[0]!.finish({ status: 'canceled' });
  runs[1]!.finish({ status: 'canceled' });
  await draining;
  assert.equal(session.stopAppRuns(), undefined);
  runs[2]!.finish({ status: 'succeeded' });
});

test('an approval card shows both message lines in the open card', { timeout: 2000 }, async (t) => {
  const { session, runs } = setup();
  const events: AGUIEvent[] = [];
  session.open({ raw: runInput('chat-a', 'run-a'), owner: 'app', sink: (event) => events.push(event) });
  const message = 'First line of the message.\nSecond line of the message.';
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  const asking = runs[0]!.ask!({
    descriptor: { id: 'mail.send' }, input: { message }, signal: lifetime.signal,
  });
  await waitFor(() => exchangeId(events));
  const html = events.flatMap((event) => event.type === EventType.CUSTOM
    ? [parseUIResource({ value: event.value })?.resource.text] : []).find((text) => text?.includes('Second line'));
  assert.ok(html);
  const { window } = new JSDOM(html);
  t.after(() => window.close());
  // A long value is drawn whole in its row's summary, which shows while the disclosure is closed.
  const visible = [...window.document.querySelectorAll('.mcpui-detail-preview, .mcpui-detail-text')]
    .find((element) => element.textContent === message
      && (element.closest('summary') !== null || element.closest('details:not([open])') === null));
  assert.ok(visible, 'both message lines are in one visible value');
  assert.equal(window.getComputedStyle(visible).whiteSpace, 'pre-wrap');
  lifetime.abort();
  assert.equal(await asking, false);
  runs[0]!.finish({ status: 'canceled' });
});
