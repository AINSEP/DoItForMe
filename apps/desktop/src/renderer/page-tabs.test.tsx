import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ReactNode } from 'react';
import * as React from 'react';
import { readWorkspaceContext, sectionsFor, type WorkspaceContext } from '@difm/contracts';

/** A bridge whose reads never answer: the tabs are all these tests look at. */
const bridge = new Proxy({}, {
  get: (_, key) => String(key).startsWith('on') ? () => () => undefined : () => new Promise(() => undefined),
}) as never;

const composed = () => Promise.all([import('./composition/extensions.tsx'), import('./composition/playground.tsx'),
  import('./composition/vault-ui.tsx'), import('./composition/chat.tsx'), import('./composition/admin-pages.tsx'),
  import('./composition/notes-office.tsx')]);
type Composed = Awaited<ReturnType<typeof composed>>;

async function mount(test: TestContext, hash: string, page: (pages: Composed) => ReactNode) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' + hash, pretendToBeVisual: true });
  Object.assign(globalThis, { React, window, document: window.document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle,
    ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window), IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const pages = await composed();
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  test.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  // The same wrapper the shell puts around admin pages.
  const { AdminPresentation } = await import('./composition/admin-presentation.tsx');
  await act(async () => root.render(<AdminPresentation><React.Suspense fallback={null}>{page(pages)}</React.Suspense></AdminPresentation>));
  await settle();
  return { window, host, settle };
}

// Pages whose tabs are a tab list, and those whose tabs are a group of pressed buttons.
const tabList = '[role="tablist"] [role="tab"]';
const pressed = (label: string) => `[role="group"][aria-label="${label}"] button`;
const pages: [page: WorkspaceContext['page'], selector: string, render: (pages: Composed) => ReactNode, noTab?: string[]][] = [
  ['plugins', tabList, ([x]) => <x.Plugins />],
  ['agent-plugins', tabList, ([x]) => <x.AgentPlugins />],
  // 'add' is listed only so an old address still validates.
  ['skills', tabList, ([x]) => <x.Skills />, ['add']],
  ['connectors', tabList, ([x]) => <x.Connectors />],
  ['integrations', tabList, ([x]) => <x.Integrations />],
  ['playground', tabList, ([, x]) => <x.Playground />],
  ['memory', pressed('Memory status'), ([, , , x]) => <x.MemoryPage bridge={bridge} />],
  ['activity', tabList, ([, , , , x]) => <x.Activity activity={bridge} />],
  ['office-docs', pressed('Office list'), ([, , , , , x]) => <x.OfficePage kind="Document" bridge={bridge} />],
  ['office-sheets', pressed('Office list'), ([, , , , , x]) => <x.OfficePage kind="Spreadsheet" bridge={bridge} />],
];

for (const [name, selector, render, noTab = []] of pages) {
  test(`every ${name} tab is a listed section, and the address switches to each`, async (context) => {
    const page = await mount(context, '/' + name, render);
    const buttons = () => [...page.host.querySelectorAll<HTMLButtonElement>(selector)];
    const selected = () => buttons().findIndex((button) => (button.getAttribute('aria-selected') ?? button.getAttribute('aria-pressed')) === 'true');
    const ids: string[] = [];
    // Last to first, so that every click leaves the tab that is showing.
    for (let at = buttons().length - 1; at >= 0; at -= 1) {
      await act(async () => buttons()[at]!.click());
      await page.settle();
      ids.unshift(new URLSearchParams(page.window.location.search).get('tab') ?? '');
    }
    assert.deepEqual(ids, sectionsFor(name).filter((id) => !noTab.includes(id)));
    for (const [at, id] of ids.entries()) {
      await act(async () => {
        page.window.history.pushState(null, '', `/${name}?tab=${id}`);
        page.window.dispatchEvent(new page.window.PopStateEvent('popstate'));
      });
      await page.settle();
      assert.equal(selected(), at, id);
    }
  });
}

test('the Folders context names the Add tab, which the assistant can also choose', () => {
  assert.equal(readWorkspaceContext('/folders?tab=add')?.section, 'add');
  assert.equal(readWorkspaceContext('/folders')?.section, 'folders');
});

test('Integrations renders the configured content for the addressed tab', async (context) => {
  const { host } = await mount(context, '/integrations?tab=webhooks', ([x]) => <x.Integrations />);
  const panel = host.querySelector('[role="tabpanel"]');
  assert.match(panel?.textContent ?? '', /Webhooks are coming soon/u);
  assert.match(panel?.textContent ?? '', /Send workspace events to another application/u);
});
