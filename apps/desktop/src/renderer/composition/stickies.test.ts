import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { RendererCommandCall } from '@difm/contracts/renderer-command';
import { stickyPatch } from '@difm/contracts';
import { openEditorDom } from '../editor-test-dom.ts';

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

it('saves changed sticky text when navigating away and skips an unchanged visit', async (test) => {
  const { window, document, root } = await openEditorDom(test);
  const { StickiesRoute } = await import('./stickies.tsx');
  const { usePageHash } = await import('../shared/page-hash.ts');
  Object.assign(globalThis, { location: window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'location'); });
  const board = '#/tasks?panel=stickies';
  let saved = note;
  const updates: unknown[] = [];
  Object.assign(window, { difm: { commands: { invoke: async (call: RendererCommandCall) => {
    if (call.id === 'stickies.list') return { items: [saved], total: 1, desktopAvailable: false };
    assert.equal(call.id, 'stickies.update');
    updates.push(call.input);
    saved = { ...saved, text: stickyPatch.parse(call.input).text!, revision: saved.revision + 1 };
    return saved;
  } } } });

  function Workspace() {
    return usePageHash() === board ? React.createElement(StickiesRoute, {}) : null;
  }
  const navigate = (hash: string) => React.act(async () => {
    window.history.replaceState(null, '', hash);
    window.dispatchEvent(new window.HashChangeEvent('hashchange'));
  });
  await navigate(board);
  await React.act(async () => root.render(React.createElement(Workspace)));
  assert.equal(document.querySelector('textarea')?.value, note.text);
  await navigate('#/tasks?view=needs-you');
  assert.deepEqual(updates, []);

  await navigate(board);
  const field = document.querySelector('textarea');
  assert.ok(field);
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Spare keys');
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  assert.deepEqual(updates, []);
  await navigate('#/calendar');
  assert.equal(document.querySelector('textarea'), null);
  assert.deepEqual(updates, [{ id: note.id, text: 'Spare keys', revision: note.revision }]);
  await navigate(board);
  assert.equal(document.querySelector('textarea')?.value, 'Spare keys');
});
