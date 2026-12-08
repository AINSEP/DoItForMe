import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EventType } from '@ag-ui/core';
import { JSDOM } from 'jsdom';
import type { ChatAgUiFrame } from '../contracts/chat-ag-ui.ts';
import type { ChatBridge } from '../contracts/bridge.ts';
import { createChatTransport } from './chat-transport.ts';

it('listens before IPC start resolves and delivers only the matching AG-UI reply', async (test) => {
  const dom = new JSDOM('', { url: 'http://localhost/#/chat' });
  Object.assign(globalThis, { location: dom.window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'location'); dom.window.close(); });
  const seen: unknown[] = [];
  let receive: ((frame: ChatAgUiFrame) => void) | undefined;
  let runId: string | undefined;
  const bridge: ChatBridge = {
    agUiIpc: {
      onEvent: ({ listener }) => {
        receive = listener;
        return () => { receive = undefined; };
      },
      start: async ({ deliveryId, input }) => {
        runId = input.runId;
        assert.deepEqual(input.forwardedProps, { agentId: 'codex', model: 'test/model', reasoning: 'high',
          activeViewId: undefined, activeOfficeId: undefined, assistantContext: undefined, workspace: undefined,
          pageContext: undefined, attachmentRefs: [], secretRedaction: undefined });
        assert.deepEqual(input.messages, [{ role: 'user', id: 'prompt-1', content: 'hello' }]);
        receive?.({ deliveryId, event: { type: EventType.RUN_STARTED, runId, threadId: 'chat-1' } });
        receive?.({ deliveryId: 'unrelated', event: { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'other', delta: 'ignore this' } });
        receive?.({ deliveryId, event: { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'reply', delta: 'one reply' } });
        receive?.({ deliveryId, event: { type: EventType.RUN_FINISHED, runId, threadId: 'chat-1' } });
      },
      detach: async () => {},
    },
    stop: async () => {},
    listAgents: async () => [],
    rescanAgents: async () => [],
    readSelection: async () => null,
    saveSelection: async () => {},
  };
  const transport = createChatTransport({ bridge, threadId: 'chat-1' });
  const input = {
    signal: new AbortController().signal,
    history: [{ id: 'prompt-1', role: 'user' as const, content: 'hello' }],
    agentId: 'codex', conversationId: 'chat-1', context: { model: 'test/model', reasoning: 'high', cwd: '/foreign' },
  };
  const accepted = await transport.startRun(input, {
    onEvent: (event) => seen.push(event),
    onDone: (events) => seen.push(events),
    onError: (error) => assert.fail(error),
  });
  assert.ok(runId);
  assert.deepEqual(accepted, { runId });
  const text = { kind: 'text', text: 'one reply' };
  assert.deepEqual(seen, [text, [text]]);
  assert.equal(receive, undefined);
});
