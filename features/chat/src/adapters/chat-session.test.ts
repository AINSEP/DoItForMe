import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';
import { approvalEventName, type AskChatApproval } from '@difm/contracts';
import { createChatAgUiApprovals } from './chat-ag-ui-approvals.ts';
import { ChatSession } from './chat-session.ts';
import { ChatAgUiTurn } from './chat-ag-ui-turn.ts';

type Run = { turn: ChatAgUiTurn<unknown, string>; signal: AbortSignal; finish: () => void; ask?: AskChatApproval };

function setup() {
  const runs = new Map<string, Run>();
  let executions = 0;
  const session = new ChatSession<unknown, string>({
    approvals: createChatAgUiApprovals(),
    ports: {
      history: { loadMessages: async () => [] },
      selection: { read: () => ({ agentId: 'claude', model: 'opus' }) },
      execute: ({ input, turn, signal, ask }) => new Promise((resolve) => {
        executions++;
        const finish = () => resolve({ status: signal.aborted ? 'canceled' as const : 'succeeded' as const });
        runs.set(input.conversationId, { turn, signal, finish, ask });
        signal.addEventListener('abort', finish, { once: true });
      }),
    },
  });
  return { session, runs, executions: () => executions };
}

function runInput(threadId: string, runId: string): RunAgentInput {
  return {
    threadId, runId, state: null, tools: [], context: [],
    messages: [{ id: 'message-' + runId, role: 'user', content: 'hello' }],
    forwardedProps: {},
  };
}

async function waitFor(check: () => boolean) {
  for (let attempt = 0; attempt < 100 && !check(); attempt++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.ok(check());
}

test('a run in another conversation starts while one conversation is still running', async () => {
  const { session, runs } = setup();
  session.open({ raw: runInput('chat-a', 'run-a'), owner: 'app', sink: () => {} });
  session.open({ raw: runInput('chat-b', 'run-b'), owner: 'app', sink: () => {} });
  assert.deepEqual([...runs.keys()], ['chat-a', 'chat-b']);
  assert.throws(() => session.open({ raw: runInput('chat-a', 'run-again'), owner: 'app', sink: () => {} }),
    { code: 'CHAT_RUN_BUSY', message: /still finishing the previous reply\. Wait for it to finish/u });
  const stopped = session.stop({ runId: 'run-a', owner: 'app' });
  assert.equal(runs.get('chat-a')?.signal.aborted, true);
  assert.equal(runs.get('chat-b')?.signal.aborted, false);
  await stopped;
  assert.equal(runs.get('chat-b')?.signal.aborted, false);
  runs.get('chat-b')?.finish();
  await runs.get('chat-b')?.turn.settled;
});

test('an approval opens for its own conversation while another conversation runs', async () => {
  const { session, runs } = setup();
  session.open({ raw: runInput('chat-a', 'run-a'), owner: 'app', sink: () => {} });
  session.open({ raw: runInput('chat-b', 'run-b'), owner: 'app', sink: () => {} });
  const run = runs.get('chat-b')!;
  let settled = false;
  const approval = run.ask!({ descriptor: { id: 'files.download' }, input: { id: 'b' }, signal: run.signal });
  approval.then(() => { settled = true; });
  await waitFor(() => session.pendingApproval('chat-b') !== undefined);
  assert.equal(settled, false);
  assert.equal(session.pendingApproval('chat-a'), undefined);
  await session.stop({ runId: 'run-b', owner: 'app' });
  assert.equal(await approval, false);
  await session.stop({ runId: 'run-a', owner: 'app' });
});

test('recent completed conversations can replay by parent and original run ID', async () => {
  const { session, runs, executions } = setup();
  const first = runInput('chat-a', 'run-a');
  const second = runInput('chat-b', 'run-b');
  session.open({ raw: first, owner: 'app', sink: () => {} });
  session.open({ raw: second, owner: 'app', sink: () => {} });
  for (const { finish, turn } of runs.values()) {
    finish();
    await turn.settled;
  }

  const reconnect = { ...runInput(first.threadId, 'reconnect'), parentRunId: first.runId, messages: [] };
  for (const raw of [reconnect, first]) {
    const events: AGUIEvent[] = [];
    session.open({ raw, owner: 'app', sink: (event) => events.push(event) });
    assert.equal(executions(), 2);
    const terminal = events.at(-1);
    assert.equal(terminal?.type, EventType.RUN_FINISHED);
    assert.equal(terminal.runId, first.runId);
  }
});

function parkExternal(session: ReturnType<typeof setup>['session'], run: Run) {
  const events: AGUIEvent[] = [];
  const detach = run.turn.follow({ sink: (event) => events.push(event), replay: false });
  run.turn.daemonRunId = run.turn.runId;
  const result = session.approve({
    daemonRunId: run.turn.runId, title: 'Review', message: 'Continue?', detail: 'Synthetic action', signal: run.signal,
  });
  detach();
  const card = events.find((event) => event.type === EventType.CUSTOM && event.name === approvalEventName);
  assert.ok(card, `Expected approval card for ${run.turn.threadId}`);
  assert.ok(result);
  const { exchangeId: interruptId } = card.value as { exchangeId: string };
  return { result, interruptId };
}

function answerExternal(session: ReturnType<typeof setup>['session'], run: Run, interruptId: string, payload: string) {
  const { threadId, runId } = run.turn;
  const raw = {
    ...runInput(threadId, runId + '-answer'), parentRunId: runId, messages: [],
    resume: [{ interruptId, status: 'resolved', payload }],
  };
  session.open({ raw, owner: 'external', sink: () => {} });
}

test('external conversations receive their own approval decisions in reverse order', async (t) => {
  const { session, runs } = setup();
  session.open({ raw: runInput('chat-a', 'run-a'), owner: 'external', sink: () => {} });
  session.open({ raw: runInput('chat-b', 'run-b'), owner: 'external', sink: () => {} });
  t.after(async () => {
    for (const { turn } of runs.values()) await session.stop({ runId: turn.runId, owner: turn.owner });
  });
  const [first, second] = [...runs.values()] as [Run, Run];
  const approvalA = parkExternal(session, first);
  const approvalB = parkExternal(session, second);
  const decisions: boolean[] = [];
  void approvalA.result.then((decision) => decisions.push(decision));
  void approvalB.result.then((decision) => decisions.push(decision));

  answerExternal(session, second, approvalB.interruptId, 'deny');
  assert.equal(await approvalB.result, false);
  assert.deepEqual(decisions, [false]);
  answerExternal(session, first, approvalA.interruptId, 'allow');
  assert.equal(await approvalA.result, true);
  assert.deepEqual(decisions, [false, true]);
});

test('completed replay is scoped by owner and conversation and evicts the oldest turn', async () => {
  const { session, runs, executions } = setup();
  const original = runInput('chat-0', 'run-0');
  const follow = (threadId: string, owner: string, parentRunId = original.runId) => session.open({
    raw: { ...runInput(threadId, 'reconnect'), parentRunId }, owner, sink: () => {},
  });
  for (let index = 0; index < 33; index++) {
    const input = runInput(`chat-${index}`, `run-${index}`);
    session.open({ raw: input, owner: 'app', sink: () => {} });
    const run = runs.get(input.threadId)!;
    run.finish();
    await run.turn.settled;
    if (index === 0) {
      assert.throws(() => follow(original.threadId, 'external'), /no longer available/u);
      assert.throws(() => follow('other-chat', 'app'), /no longer available/u);
    }
  }
  assert.throws(() => follow(original.threadId, 'app'), /no longer available/u);
  follow('chat-1', 'app', 'run-1');
  assert.equal(executions(), 33);
});

test('external approval capacity is explicit and releases when a turn ends', async (t) => {
  const approvals = createChatAgUiApprovals();
  const cancel = new AbortController();
  t.after(() => cancel.abort());
  const turns = Array.from({ length: 33 }, (_, index) => new ChatAgUiTurn({
    threadId: `chat-${index}`, owner: 'external', runId: `run-${index}`,
  }));
  const request = (turn: ChatAgUiTurn) => approvals.request({
    turn, signal: cancel.signal, title: 'Review', message: 'Continue?', detail: 'Synthetic action',
  });
  const pending = turns.slice(0, 32).map(request);
  const overflow = turns[32]!;
  const capacity = { code: 'CHAT_APPROVAL_CAPACITY', message: /approval slots/u };
  await assert.rejects(request(turns[0]!), capacity);
  await assert.rejects(request(overflow), capacity);
  turns[0]!.finish({ status: 'canceled' });
  assert.equal(await pending[0], false);
  const admitted = request(overflow);
  assert.equal(overflow.awaitingInput, true);
  cancel.abort();
  assert.equal(await admitted, false);
});
