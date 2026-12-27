import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { ActivityBridge, ActivityQuery } from '@difm/contracts';
import type { AdminUi } from '../react/ports.ts';

const none = () => null;
const children = ({ children }: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, children);
const ui = {
  useT: () => (key: string) => key,
  useFormats: () => ({ t: (key: string) => key, date: () => 'today', number: String }),
  Disclosure: children, TabPanel: children, TabBar: none, IconButton: none, Glyph: none, PageHeading: none, EmptyState: none,
  usePageTab: () => ({ tab: 'attempts', onTabChange: () => undefined }),
} as unknown as AdminUi;

const row = { cursor: 1, at: '2026-01-01T00:00:00Z', runId: 'run', principal: 'desktop-operator', agent: '', tool: 'library.search',
  source: 'command', risk: 'read', approval: 'not-required', outcome: 'completed', durationMs: 1, digest: 'abc' };

it('offers the loaded tools and people by readable name and sends the exact stored value', async (test) => {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/activity' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element, IS_REACT_ACT_ENVIRONMENT: true };
  const nodeFormData = globalThis.FormData;
  Object.assign(globalThis, globals, { FormData: window.FormData });
  const { createRoot } = await import('react-dom/client');
  const { Activity } = await import('../react/Activity.tsx');
  const root = createRoot(document.querySelector('main')!);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    globalThis.FormData = nodeFormData;
  });
  const queries: ActivityQuery[] = [];
  // A filtered load returns nothing, so the choices must survive without the rows they came from.
  const activity = { list: async (query: ActivityQuery) => { queries.push(query); return { rows: query.principal ? [] : [row] }; } } as unknown as ActivityBridge;
  await React.act(async () => root.render(React.createElement(Activity, { ui, activity })));

  const who = () => document.querySelector('select[name="principal"]') as HTMLSelectElement;
  assert.deepEqual([...who().options].map((option) => [option.value, option.textContent]), [['', 'Any'], ['desktop-operator', 'You']]);
  who().value = 'desktop-operator';
  (document.querySelector('select[name="tool"]') as HTMLSelectElement).value = 'library.search';
  await React.act(async () => { document.querySelector('form')!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
  assert.deepEqual(queries.at(-1), { tool: 'library.search', principal: 'desktop-operator', view: 'attempts' });
  assert.equal(who().value, 'desktop-operator');
});
