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

it('offers the mark on the last finished reply only, with a callback that outlives new transcripts', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const { useReplyMark } = await import('@difm/chat/react');
  const root = createRoot(window.document.querySelector('main')!);
  test.after(async () => { await act(async () => root.unmount()); window.close(); });
  const Mark = () => <button type="button">mark</button>;
  const seen: ReturnType<typeof useReplyMark>[] = [];
  function Probe({ transcript, busy }: { transcript: typeof messages; busy: boolean }) {
    seen.push(useReplyMark({ Mark, messages: transcript, conversationId: 'chat-1', busy }));
    return null;
  }
  const render = (transcript: typeof messages, busy = false) => act(async () => root.render(<Probe transcript={transcript} busy={busy} />));
  await render(messages);
  await render([...messages]);
  assert.equal(seen[1], seen[0], 'same reply, same callback');
  const actions = seen[1]!;
  assert.ok(actions(messages[1]!), 'shown on the reply');
  assert.equal(actions(messages[0]!), null, 'not on the person\'s own message');
  await render(messages, true);
  assert.equal(seen.at(-1)!(messages[1]!), null, 'hidden while a turn runs');
});
