import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act } from 'react';
import type { InstalledPackage } from '@difm/contracts';

const installed = ([
  { id: 'inventory', family: 'regular', name: 'Inventory plugin', files: ['jini.plugin.json'] },
  { id: 'receipts', family: 'agent', name: 'Receipts plugin', files: ['plugin.json'] },
] satisfies readonly Partial<InstalledPackage>[]).map((pkg) => ({
  ...pkg, version: '1.0.0', enabled: true, bundled: false, skills: [], mcpServers: [],
}));

async function openWorkspace(t: TestContext) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost/plugins', pretendToBeVisual: true });
  const { document } = window;
  Object.assign(window, { difm: { plugins: {
    list: async () => installed, layers: async () => ({ overrides: [], notes: '', data: [] }),
    file: async ({ id }: { id: string }) => JSON.stringify({ id }),
  } } });
  const globals = { React, window, document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, HTMLButtonElement: window.HTMLButtonElement,
    MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle,
    requestAnimationFrame: window.requestAnimationFrame.bind(window), cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    ResizeObserver: class { observe() {} disconnect() {} }, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.querySelector('main')!);
  t.after(async () => {
    await act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const { AdminPresentation } = await import('./admin-presentation.tsx');
  const render = (view: React.ReactNode) => act(async () => root.render(<AdminPresentation>{view}</AdminPresentation>));
  return { window, document, render };
}

async function clickButton(root: ParentNode, label: string) {
  const button = [...root.querySelectorAll('button')].find((item) =>
    (item.getAttribute('aria-label') ?? item.textContent) === label);
  assert.ok(button, 'Expected button ' + label);
  await act(async () => button.click());
}

async function editNote(window: JSDOM['window'], modal: Element) {
  await clickButton(modal, 'Notes');
  const textarea = modal.querySelector('textarea');
  assert.ok(textarea);
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'Unsaved note');
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const save = [...modal.querySelectorAll('button')].find((button) => button.textContent === 'Save notes');
  assert.equal(save?.disabled, false);
}

test('keeps or discards a note draft when closing plugin and agent plugin details', async (t) => {
  const { window, document, render } = await openWorkspace(t);
  const { Plugins, AgentPlugins } = await import('./extensions.tsx');
  for (const [View, route, pkg] of [[Plugins, 'plugins', installed[0]!], [AgentPlugins, 'agent-plugins', installed[1]!]] as const) {
    window.history.pushState(null, '', '/' + route);
    await render(<View />);
    await clickButton(document, 'Details for ' + pkg.name);
    const modal = document.querySelector('.jini-agent-plugin-source-modal');
    assert.ok(modal);
    assert.equal(modal.querySelector('[data-preview-modal-title]')?.textContent, pkg.name);
    assert.equal(modal.querySelector('h3')?.textContent, pkg.files[0]);
    assert.equal(modal.querySelector('.jini-code-viewer__line-content')?.textContent, JSON.stringify({ id: pkg.id }));
    await editNote(window, modal);
    await clickButton(modal, 'Close');
    const confirmation = document.querySelector('dialog.confirm-dialog[open]');
    assert.ok(confirmation);
    assert.equal(confirmation.querySelector('h2')?.textContent, 'Discard unsaved changes?');
    await clickButton(confirmation, 'Keep editing');
    assert.equal(modal.querySelector('textarea')?.value, 'Unsaved note');
    await clickButton(modal, 'Package files');
    await clickButton(modal, 'Notes');
    assert.equal(modal.querySelector('textarea')?.value, 'Unsaved note');
    await clickButton(modal, 'Close');
    const again = document.querySelector('dialog.confirm-dialog[open]');
    assert.ok(again);
    await clickButton(again, 'Discard changes');
    assert.equal(document.querySelector('.jini-agent-plugin-source-modal'), null);
  }
});
