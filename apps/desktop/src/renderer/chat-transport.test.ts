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

for (const [origin, page, expected] of [
  ['#/chat', 'calendar', 1],
  ['#/chat?thread=active', 'calendar?date=2026-12-08&event=design-review', 1],
  ['#/tasks', 'calendar', 0],
  ['#/chat', 'schedules', 0],
] as const) {
  it(`calendar.open dock policy from ${origin} to ${page}`, async (test) => {
    const dom = new JSDOM('', { url: 'http://localhost/' + origin });
    const { window } = dom;
    Object.assign(globalThis, { window, location: window.location });
    test.after(() => {
      Reflect.deleteProperty(globalThis, 'window');
      Reflect.deleteProperty(globalThis, 'location');
      window.close();
    });
    const opened: string[] = [];
    window.addEventListener('difm.open-page', () => opened.push(window.location.hash));
    const changed = new Promise<void>((resolve) => window.addEventListener('hashchange', () => resolve(), { once: true }));
    const bridge: ChatBridge = {
      agUiHttp: async ({ input: { threadId, runId } }) => {
        const frames = [
          { type: EventType.RUN_STARTED, threadId, runId },
          { type: EventType.CUSTOM, name: 'difm.open-page', value: page },
          { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'reply', delta: 'Still here' },
          { type: EventType.RUN_FINISHED, threadId, runId },
        ];
        return new Response(frames.map((frame) => 'data: ' + JSON.stringify(frame) + '\n\n').join(''),
          { headers: { 'Content-Type': 'text/event-stream' } });
      },
      stop: async () => {}, listAgents: async () => [], rescanAgents: async () => [],
      readSelection: async () => null, saveSelection: async () => {},
    };
    const seen: unknown[] = [];
    const transport = createChatTransport({ bridge, threadId: 'active' });
    await new Promise<void>((resolve, reject) => {
      void transport.startRun({
        signal: new AbortController().signal, conversationId: 'active', agentId: 'codex',
        history: [{ id: 'prompt', role: 'user', content: 'Open page' }],
      }, {
        onEvent: (event) => seen.push(event), onDone: () => resolve(), onError: reject,
      }).catch(reject);
    });
    assert.equal(window.location.hash, '#/' + page);
    await changed;
    assert.deepEqual(opened, expected ? ['#/' + page] : []);
    assert.deepEqual(seen, [{ kind: 'text', text: 'Still here' }]);
  });
}
