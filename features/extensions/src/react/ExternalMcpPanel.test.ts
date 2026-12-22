import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { ExtensionUi } from './ui.ts';

async function mount(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/connectors' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { ExternalMcpPanel } = await import('./ExternalMcpPanel.tsx');
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  return { ExternalMcpPanel, document, root };
}

const ui = {
  useT: () => (key: string) => key,
  EmptyState: ({ title }: { title: string }) => React.createElement('p', null, title),
} as unknown as ExtensionUi;

const failures = [
  ['the desktop bridge', new Error("Error invoking remote method 'difm:mcp:list': Error: [DIFM_MCP_SOURCE_UNREADABLE] A saved MCP server could not be read."),
    '[DIFM_MCP_SOURCE_UNREADABLE] A saved MCP server could not be read.'],
  ['the browser bridge', Object.assign(new Error('This DIFM tab is no longer connected.'), { code: 'DIFM_NO_TAB' }),
    '[DIFM_NO_TAB] This DIFM tab is no longer connected.'],
] as const;

for (const [host, error, message] of failures) {
  it(`shows the specific message and code when the list fails over ${host}`, async (test) => {
    const { ExternalMcpPanel, document, root } = await mount(test);
    const bridge = { list: () => Promise.reject(error) } as unknown as Parameters<typeof ExternalMcpPanel>[0]['bridge'];
    await React.act(async () => root.render(React.createElement(ExternalMcpPanel, { ui, bridge, grantsOnly: true })));
    assert.equal(document.querySelector('[role="alert"]')?.textContent, message);
  });
}
