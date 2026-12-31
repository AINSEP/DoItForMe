import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';

async function openSettings(test: TestContext, hash: string) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' + hash, pretendToBeVisual: true });
  Object.assign(globalThis, { React, window, document: window.document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle,
    ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window), IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  // The app's Settings screen with its AI agent tab; the other tabs are not contributed here.
  const { Settings } = await import('@difm/admin/react');
  const { adminUi } = await import('./composition/admin-ui.ts');
  const { AgentSettings } = await import('./composition/extensions.tsx');
  const { AdminPresentation } = await import('./composition/admin-presentation.tsx');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  test.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const execution = { id: 'execution', label: 'AI agent',
    panel: <AgentSettings inventory={{ agents: [], loading: false, error: null, rescan: async () => {} }} canScan={false} /> };
  // The AI agent tab reads none of the appearance settings.
  const props = { ui: adminUi, version: '0', execution, sections: [], preferences: {} } as never;
  await act(async () => root.render(<AdminPresentation><React.Suspense fallback={null}>
    {React.createElement(Settings, props)}</React.Suspense></AdminPresentation>));
  await settle();
  const mode = () => [...host.querySelectorAll('.difm-execution-modes button')]
    .find((button) => button.getAttribute('aria-pressed') === 'true')?.textContent;
  const go = async (next: () => unknown) => { await act(async () => next()); await settle(); };
  return { window, host, mode, go };
}

test('a link opens BYOK, the buttons write the address, and Back returns', async (context) => {
  const page = await openSettings(context, '/settings?tab=execution-byok');
  assert.equal(page.mode(), 'BYOK');
  const local = [...page.host.querySelectorAll<HTMLButtonElement>('.difm-execution-modes button')][0]!;
  await page.go(() => local.click());
  assert.deepEqual([page.window.location.pathname + page.window.location.search, page.mode()], ['/settings?tab=execution', 'Local CLI']);
  // The test browser goes back on a later task, so wait for its event instead of a fixed time.
  const returned = new Promise((resolve) => page.window.addEventListener('popstate', resolve, { once: true }));
  await page.go(() => { page.window.history.back(); return returned; });
  assert.equal(page.mode(), 'BYOK');
});

test('an existing link and an unknown value show Local CLI', async (context) => {
  const page = await openSettings(context, '/settings?tab=execution');
  assert.equal(page.mode(), 'Local CLI');
  await page.go(() => {
    page.window.history.pushState(null, '', '/settings?tab=nothing');
    page.window.dispatchEvent(new page.window.PopStateEvent('popstate'));
  });
  assert.equal(page.mode(), 'Local CLI');
});
