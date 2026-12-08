import { registerChatSurfaceFixture } from '@difm/chat/testing';
import assert from 'node:assert/strict';
import { MessageRow } from '@jini-ai/chat/react';
import type { AgentEvent } from '@jini-ai/core/contracts/site/chat-core';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { ChatAgUiFrame } from '../contracts/chat-ag-ui.ts';
import { ChatAgUiTurn } from './chat-ag-ui-turn.ts';
import type { ChatBridge } from '../contracts/bridge.ts';
import { chartRenderTool } from './chat-render-tool.ts';
import { createChatTransport } from '../renderer/chat-transport.ts';
import { DesktopChatSurfaces } from '../renderer/components/ChatSurfaces.tsx';

async function callTool({ input }: { input: unknown }) {
  const messages: unknown[] = [];
  const result = await chartRenderTool.handler({
    executionId: 'call-1', principal: { id: 'desktop-operator', roles: ['owner'] },
    run: { id: 'run-1' }, input, signal: new AbortController().signal,
  }, { emitSurface: async ({ channel, payload }) => {
    assert.equal(channel, 'a2ui');
    messages.push(payload['message']);
  } });
  return { result, messages };
}

function fakeRunTransport({ messages }: { messages: unknown[] }) {
  let receive: ((frame: ChatAgUiFrame) => void) | undefined;
  const bridge: ChatBridge = {
    agUiIpc: {
      onEvent: ({ listener }) => {
        receive = listener;
        return () => { receive = undefined; };
      },
      start: async ({ input, deliveryId }) => {
        const turn = new ChatAgUiTurn({ runId: input.runId, threadId: input.threadId, owner: 'app' });
        turn.follow({ sink: (event) => receive?.({ deliveryId, event }), replay: false });
        for (const data of messages) turn.project({ kind: 'ext', name: 'a2ui', data });
        turn.finish({ status: 'succeeded' });
      },
      detach: async () => {},
    },
    stop: async () => {}, listAgents: async () => [], rescanAgents: async () => [],
    readSelection: async () => null, saveSelection: async () => {},
  };
  return createChatTransport({ bridge, threadId: 'chat-1' });
}

async function renderRun({ messages, inspect }: { messages: unknown[]; inspect: (main: HTMLElement) => void }) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/chat' });
  const globals = { window: dom.window, document: dom.window.document, location: dom.window.location, IS_REACT_ACT_ENVIRONMENT: true };
  const main = dom.window.document.querySelector('main')!;
  Object.assign(globalThis, globals);
  const root = createRoot(main);
  const transport = fakeRunTransport({ messages });
  let events: AgentEvent[] = [];
  try {
    await transport.startRun({
      signal: new AbortController().signal, agentId: 'claude',
      history: [{ id: 'prompt-1', role: 'user', content: 'make a pie chart of A 30, B 50, C 20' }],
    }, { onEvent: () => {}, onError: (error) => assert.fail(error), onDone: (done) => { events = done; } });
    await act(async () => root.render(createElement(DesktopChatSurfaces, { transport, children:
      createElement(MessageRow, { toolCallDisplay: 'hidden', runSucceeded: true, message: {
        id: 'reply-1', role: 'assistant', content: '', events, runId: 'run-1', runStatus: 'succeeded',
      } }),
    })));
    inspect(main);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
}

registerChatSurfaceFixture({ callTool, renderRun });
