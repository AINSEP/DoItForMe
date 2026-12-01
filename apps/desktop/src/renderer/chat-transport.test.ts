import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { ChatBridge, ChatEvent } from '../contracts/bridge.ts';
import { createChatTransport } from './chat-transport.ts';

it('listens before start resolves and delivers only the matching reply, once', async () => {
  const seen: unknown[] = [];
  let receive: ((event: ChatEvent) => void) | undefined;
  const bridge: ChatBridge = {
    onEvent: ({ listener }) => {
      receive = listener;
      return () => { receive = undefined; };
    },
    start: async ({ requestId, ...input }) => {
      assert.deepEqual(input, { prompt: 'hello', agentId: 'opencode', model: 'test/model', reasoning: 'high',
        conversationId: 'chat-1', messageId: 'prompt-1' });
      receive?.({ requestId: 'unrelated', kind: 'text', text: 'ignore this' });
      receive?.({ requestId, kind: 'text', text: 'one reply' });
      receive?.({ requestId, kind: 'end', status: 'succeeded' });
      return { runId: 'run-1' };
    },
    stop: async () => {},
    listAgents: async () => [],
    rescanAgents: async () => [],
    readSelection: async () => null,
    saveSelection: async () => {},
    history: {} as NonNullable<ChatBridge['history']>,
  };
  const transport = createChatTransport({ bridge });
  const input = {
    signal: new AbortController().signal,
    history: [{ id: 'prompt-1', role: 'user' as const, content: 'hello' }],
    agentId: 'opencode', conversationId: 'chat-1', context: { model: 'test/model', reasoning: 'high', cwd: '/foreign' },
  };
  assert.deepEqual(await transport.startRun(input, {
    onEvent: (event) => seen.push(event),
    onDone: (events) => seen.push(events),
    onError: (error) => assert.fail(error),
  }), { runId: 'run-1' });
  const text = { kind: 'text', text: 'one reply' };
  assert.deepEqual(seen, [text, [text]]);
  assert.equal(receive, undefined);
});
