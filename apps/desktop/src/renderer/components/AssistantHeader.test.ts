import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';

type Session = Parameters<typeof import('./AssistantHeader.tsx').AssistantHeader>[0]['session'];

// A host translator that marks every key, so a component using the real hook is visible.
const mark = (key: string) => `«${key}»`;

async function mount(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/chat' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  // React detects input event support when its DOM renderer first loads.
  const { createRoot } = await import('react-dom/client');
  const { AssistantHeader, ChatHistory } = await import('./AssistantHeader.tsx');
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const session = { active: undefined, loading: false, create() {}, rename() {} } as unknown as Session;
  return { AssistantHeader, ChatHistory, document, session, root };
}

it('takes the translation hook as a prop in the header actions and the history pane', async (test) => {
  const { AssistantHeader, ChatHistory, document, session, root } = await mount(test);
  await React.act(async () => root.render(React.createElement(AssistantHeader, {
    session, busy: false, history: { open: false, toggle() {} }, useTHook: () => mark,
  })));
  const labels = [...document.querySelectorAll('header button')].map((button) => button.getAttribute('aria-label'));
  assert.deepEqual(labels, ['«New chat»', '«Show conversations»']);

  await React.act(async () => root.render(React.createElement(ChatHistory, {
    session, busy: false, open: false, overlay: false, close() {}, useTHook: () => mark,
  })));
  assert.equal(document.querySelector('aside')?.getAttribute('aria-label'), '«Conversations»');
});
