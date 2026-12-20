import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { SettingsDialogTab } from '@jini-ai/ui';

// A host translator that marks every key, so a component using the real hook is visible.
const mark = (key: string) => `«${key}»`;

const tabs = [
  { id: 'one', label: 'One', title: 'One title', panel: React.createElement('p', null, 'panel one') },
  { id: 'two', label: 'Two', title: 'Two title', panel: React.createElement('p', null, 'panel two') },
] as unknown as readonly [SettingsDialogTab, ...SettingsDialogTab[]];

async function mount(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/settings' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  // React detects input event support when its DOM renderer first loads.
  const { createRoot } = await import('react-dom/client');
  const { InlinePageTabs } = await import('./InlinePageTabs.tsx');
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  return { InlinePageTabs, document, root };
}

it('takes the tab and translation hooks as props', async (test) => {
  const { InlinePageTabs, document, root } = await mount(test);
  await React.act(async () => root.render(React.createElement(InlinePageTabs, {
    route: 'settings', label: 'Settings', kicker: 'Settings kicker', tabs,
    useTHook: () => mark, usePageTabHook: () => ({ tab: 'two', onTabChange() {} }),
  })));
  const text = document.body.textContent ?? '';
  assert.match(text, /«Two title»/u);
  assert.match(text, /panel two/u);
  assert.doesNotMatch(text, /panel one/u);
});
