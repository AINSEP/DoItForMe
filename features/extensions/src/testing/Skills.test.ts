import assert from 'node:assert/strict';
import { it } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExtensionUi } from '../react/ui.ts';

it('offers adding a skill as one link on the Skills tab, not as a tab', async () => {
  Object.assign(globalThis, { React });
  const { Skills } = await import('../react/Skills.tsx');
  let ids: string[] = [];
  const ui = {
    useT: () => (key: string) => key,
    readBridge: () => undefined,
    Glyph: () => null,
    EmptyState: ({ title }: { title: string }) => React.createElement('p', null, title),
    InlinePageTabs: ({ tabs }: Parameters<ExtensionUi['InlinePageTabs']>[0]) => {
      ids = tabs.map(({ id }) => id);
      // The first tab is where an address naming an unknown tab, such as the old ?tab=add, ends up.
      return React.createElement(React.Fragment, null, tabs[0].panel);
    },
  } as unknown as ExtensionUi;
  const html = renderToStaticMarkup(React.createElement(Skills, { ui }));
  Reflect.deleteProperty(globalThis, 'React');
  assert.deepEqual(ids, ['skills', 'import']);
  assert.equal(html.match(/href="#\/agent-plugins\?tab=add"/gu)?.length, 1);
  assert.match(html, />Add a skill<\/a>/u);
});
