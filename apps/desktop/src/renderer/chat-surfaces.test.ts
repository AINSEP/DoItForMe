import assert from 'node:assert/strict';
import { it } from 'node:test';
import { MessageRow } from '@jini-ai/chat/react';
import type { AgentEvent } from '@jini-ai/core/contracts/site/chat-core';
import { createLabCatalog } from '@jini-ai/protocol/a2ui';
import type { RunEvent } from '@jini-ai/protocol';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { ChatBridge, ChatEvent } from '../contracts/bridge.ts';
import { pieChartComponentId } from '../contracts/chat-chart.ts';
import { chartRenderTool } from '../main/chat-render-tool.ts';
import { toChatEvent } from '../main/chat-run-stream.ts';
import { createChatTransport } from './chat-transport.ts';
import { DesktopChatSurfaces } from './components/ChatSurfaces.tsx';

const data = [{ name: 'A', value: 30 }, { name: 'B', value: 50 }, { name: 'C', value: 20 }];
const component = { id: 'root', component: pieChartComponentId, data };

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
  let receive: ((event: ChatEvent) => void) | undefined;
  const bridge: ChatBridge = {
    onEvent: ({ listener }) => {
      receive = listener;
      return () => { receive = undefined; };
    },
    start: async ({ requestId }) => {
      messages.forEach((message, index) => {
        const event: RunEvent<'agent', { type: 'a2ui'; message: unknown }> = {
          runId: 'run-1', eventId: `run-1:${index}`, opaqueCursor: String(index), protocolVersion: 1,
          durability: 'durable', ts: index, kind: 'agent', payload: { type: 'a2ui', message },
        };
        const delivery = toChatEvent({ requestId, event });
        assert.ok(delivery);
        receive?.(delivery);
      });
      receive?.({ requestId, kind: 'end', status: 'succeeded' });
      return { runId: 'run-1' };
    },
    stop: async () => {}, listAgents: async () => [], rescanAgents: async () => [],
    readSelection: async () => null, saveSelection: async () => {},
  };
  return createChatTransport({ bridge });
}

async function renderRun({ messages, inspect }: { messages: unknown[]; inspect: (main: HTMLElement) => void }) {
  const dom = new JSDOM('<main></main>');
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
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

it('renders Recharts sectors and their values from a fake assistant_render_ui run', async () => {
  const { result, messages } = await callTool({ input: { components: [component] } });
  assert.match(JSON.stringify(result), /Pie chart sent/);
  await renderRun({ messages, inspect: (main) => {
    const sectors = [...main.querySelectorAll('.recharts-pie-sector path[d]')];
    assert.equal(sectors.length, 3, main.innerHTML);
    assert.deepEqual(sectors.map((sector) => sector.getAttribute('aria-label')), ['A 30', 'B 50', 'C 20']);
    assert.deepEqual([...main.querySelectorAll('.difm-chat-pie-legend li')].map((node) => node.textContent), ['A 30', 'B 50', 'C 20']);
  } });
});

it('rejects invalid chart input and shows a clear refusal for malformed incoming surface data', async () => {
  const invalid = { ...component, data: [{ name: 'A', value: -30 }] };
  await assert.rejects(callTool({ input: { components: [invalid] } }), /Invalid pie chart surface at components\.0\.data\.0\.value/);
  const surfaceId = 'bad-surface';
  const messages = [
    { version: 'v1.0', createSurface: { surfaceId, catalogId: createLabCatalog({}).catalogId } },
    { version: 'v1.0', updateComponents: { surfaceId, components: [invalid] } },
  ];
  await renderRun({ messages, inspect: (main) => {
    assert.match(main.querySelector('.a2ui-surface-refused')?.textContent ?? '', /A2UI surface refused.*value/i);
    assert.equal(main.querySelector('.recharts-pie'), null);
  } });
});
