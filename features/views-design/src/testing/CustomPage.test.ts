import assert from 'node:assert/strict';
import { it } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CustomPageUi } from '../react/views/CustomPage.tsx';

it('moves and trashes a saved page with named icon buttons', async () => {
  Object.assign(globalThis, { React });
  const { CustomPage } = await import('../react/views/CustomPage.tsx');
  const ui = {
    t: (key: string) => key,
    route: new URLSearchParams(),
    PageHeading: () => null,
    EmptyState: () => null,
    ImportPage: () => null,
    PluginPageAccess: () => null,
    IconButton: ({ label, icon }: { label: string; icon: string }) => React.createElement('button', { 'aria-label': label, 'data-icon': icon }),
  } as unknown as CustomPageUi;
  const pages = ['a', 'b', 'c'].map((id) => ({ id, revision: 1, title: id, pinned: true }));
  const html = renderToStaticMarkup(React.createElement(CustomPage, {
    ui, pages, bridge: {}, plugins: [],
  } as unknown as React.ComponentProps<typeof CustomPage>));
  Reflect.deleteProperty(globalThis, 'React');
  for (const [label, icon] of [['Move up', 'arrow-up-line'], ['Move down', 'arrow-down-line'], ['Move to Trash', 'delete-bin-line']]) {
    assert.match(html, new RegExp(`aria-label="${label}" data-icon="${icon}"`, 'u'));
    assert.doesNotMatch(html, new RegExp(`>${label}<`, 'u'));
  }
});
