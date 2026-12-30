import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';
import type { ExtensionUi } from '@difm/extensions/react';

it('closes the add connector window with an X, not a word', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost/#/connectors' });
  const { document } = window;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node,
    HTMLDialogElement: window.HTMLDialogElement, getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { Connectors } = await import('@difm/extensions/react');
  const { WorkspaceDialog } = await import('./shared/WorkspaceDialog.tsx');
  const root = createRoot(document.body);
  test.after(async () => {
    await act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const mcp = { list: async () => [], runAdd: async () => {} };
  const ui = {
    useT: () => (key: string) => key,
    usePageTab: () => ({ tab: 'add', onTabChange: () => {} }),
    readBridge: () => ({ mcp }),
    Glyph: () => null, PageHeading: () => null, TabBar: () => null, ConfirmDialog: () => null,
    TabPanel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    WorkspaceDialog,
  } as unknown as ExtensionUi;
  await act(async () => root.render(<Connectors ui={ui} />));
  const add = [...document.querySelectorAll('button')].find(({ textContent }) => textContent === 'Add connector');
  await act(async () => add!.click());
  const close = document.querySelector('dialog button[aria-label="Close"]');
  assert.ok(close);
  assert.equal(close.textContent?.trim(), '');
  assert.equal([...document.querySelectorAll('dialog button')].some(({ textContent }) => textContent === 'Close'), false);
  assert.ok(document.querySelector('dialog .difm-dialog-body input[type="search"]'));
});
