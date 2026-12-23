import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';

const note = { id: '00000000-0000-4000-8000-000000000001', title: 'Keys', text: 'Keys', revision: 1, color: 'blue' as const,
  order: 0, pinned: true };

it('caps typing in the pinned sticky at 4,000 characters and keeps the app\'s button styles', async (test) => {
  const dom = new JSDOM('<main id="root"></main>', { url: 'http://localhost/' });
  const { window } = dom;
  const globals = { React, window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element,
    navigator: window.navigator, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const { createRoot } = await import('react-dom/client');
  const { StickyWindowRoute } = await import('./stickies.tsx');
  const root = createRoot(window.document.getElementById('root')!);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const name of Object.keys(globals)) Reflect.deleteProperty(globalThis, name);
    Object.defineProperty(globalThis, 'navigator', previous);
  });
  const bridge = { read: async () => note, save: async () => note, unpin: async () => {}, onChanged: () => () => {} };
  await React.act(async () => root.render(React.createElement(StickyWindowRoute, { bridge })));
  await React.act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

  assert.equal(window.document.querySelector('textarea')?.maxLength, 4000);
  const buttons = [...window.document.querySelectorAll('button')];
  assert.deepEqual(buttons.map((button) => [button.getAttribute('aria-label'), button.className]),
    [['Close and unpin sticky', 'difm-icon-button'], ['Save sticky text', 'difm-icon-button']]);
});
