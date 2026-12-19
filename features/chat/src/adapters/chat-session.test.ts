import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RunAgentInput } from '@ag-ui/core';
import type { AskChatApproval } from '@difm/contracts';
import { createChatAgUiApprovals } from './chat-ag-ui-approvals.ts';
import { ChatSession } from './chat-session.ts';
import type { ChatAgUiTurn } from './chat-ag-ui-turn.ts';

type Run = { turn: ChatAgUiTurn<unknown, string>; signal: AbortSignal; finish: () => void; ask?: AskChatApproval };

function setup() {
  const runs = new Map<string, Run>();
  const session = new ChatSession<unknown, string>({
    approvals: createChatAgUiApprovals(),
    ports: {
      history: { loadMessages: async () => [] },
      selection: { read: () => ({ agentId: 'claude', model: 'opus' }) },
      execute: ({ input, turn, signal, ask }) => new Promise((resolve) => {
        const finish = () => resolve({ status: signal.aborted ? 'canceled' as const : 'succeeded' as const });
        runs.set(input.conversationId, { turn, signal, finish, ask });
        signal.addEventListener('abort', finish, { once: true });
      }),
    },
  });
  return { session, runs };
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
