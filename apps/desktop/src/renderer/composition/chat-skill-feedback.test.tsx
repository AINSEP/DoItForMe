import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';
import type { SkillsBridge } from '@difm/contracts';


const messages = [
  { id: 'u1', role: 'user' as const, content: 'Do it' },
  { id: 'a1', role: 'assistant' as const, content: 'Done', runId: 'run-1', runStatus: 'succeeded' as const },
];

Object.assign(globalThis, { React });

it('asks for the skill status of a finished reply once, not once per render', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const { ChatSkillMark } = await import('./chat-skill-feedback.tsx');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  test.after(async () => { await act(async () => root.unmount()); window.close(); });
  let reads = 0;
  // Each answer is a new object, as it is over the real bridge. Stop answering if the component loops.
  const bridge = { onChanged: () => () => {}, request: () => ++reads > 5 ? new Promise(() => {}) : Promise.resolve(null) } as unknown as SkillsBridge;
  const view = () => <ChatSkillMark bridge={bridge} messages={messages} conversationId="chat-1" busy={false} />;
  await act(async () => root.render(view()));
  for (let turn = 0; turn < 10; turn++) await act(async () => { await nextTurn(); });
  await act(async () => root.render(view()));
  assert.ok(host.querySelector('button'), 'the mark button is shown');
  assert.equal(reads, 1);
});
