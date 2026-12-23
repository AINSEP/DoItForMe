import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, type ComponentProps } from 'react';
import * as React from 'react';
import { JSDOM } from 'jsdom';
import type { DocumentsUi } from '../react/ports.js';
import { DeckToolbar } from '../react/slides/DeckEditor.js';

test('pressing Rename again keeps the revision the typed title started from', async (context) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  context.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  const written: unknown[] = [];
  const ui = {
    useT: () => (message: string) => message,
    Glyph: () => null,
    IconButton: ({ label, onClick }: { label: string; onClick?: () => void }) =>
      <button type="button" aria-label={label} onClick={onClick} />,
  } as unknown as DocumentsUi;
  const props = {
    ui, useEditorFullscreenHook: () => ({ fullscreen: false, toggle: () => {} }),
    slideId: 'slide', disabled: false, present: () => {}, bridge: {}, action: {}, style: { trigger: null },
    write: async (request: unknown) => { written.push(request); },
  };
  const show = (revision: number, title: string) => act(async () => root.render(<DeckToolbar
    {...props as unknown as ComponentProps<typeof DeckToolbar>}
    deck={{ id: 'deck', revision, title, theme: 'paper', slides: [], canUndo: false } as unknown as ComponentProps<typeof DeckToolbar>['deck']} />));
  const rename = () => act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Rename"]')!.click());

  await show(1, 'Roadmap');
  await rename();
  await show(2, 'Renamed elsewhere');
  await rename();
  await act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());

  assert.deepEqual(written, [{ type: 'rename', id: 'deck', revision: 1, title: 'Roadmap' }]);
});
