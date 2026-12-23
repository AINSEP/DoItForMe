import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { ExtensionUi } from '../react/ui.ts';

async function mount(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/connectors' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true };
  const nodeFormData = globalThis.FormData;
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { ExternalMcpPanel } = await import('../react/ExternalMcpPanel.tsx');
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) if (key !== 'FormData') Reflect.deleteProperty(globalThis, key);
    // FormData is Node's own global, so it is put back rather than deleted.
    globalThis.FormData = nodeFormData;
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

async function submitStdio(test: TestContext, args: string) {
  const { ExternalMcpPanel, document, root } = await mount(test);
  const added: unknown[] = [];
  const bridge = { list: async () => [], runAdd: async (input: unknown) => { added.push(input); } } as unknown as Parameters<typeof ExternalMcpPanel>[0]['bridge'];
  await React.act(async () => root.render(React.createElement(ExternalMcpPanel, { ui, bridge, grantsOnly: false })));
  const window = document.defaultView!;
  const transport = document.querySelector('select[name="transport"]') as HTMLSelectElement;
  await React.act(async () => { transport.value = 'stdio'; transport.dispatchEvent(new window.Event('change', { bubbles: true })); });
  (document.querySelector('[name="name"]') as HTMLInputElement).value = 'Files';
  (document.querySelector('[name="command"]') as HTMLInputElement).value = 'node';
  (document.querySelector('textarea[name="args"]') as HTMLTextAreaElement).value = args;
  await React.act(async () => {
    document.querySelector('form')!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  return { added, alert: document.querySelector('[role="alert"]')?.textContent };
}

const accepted = [
  ['one argument per line, keeping spaces', '/my files/server.js\n\n  --root\n/home/me/My Documents\n', ['/my files/server.js', '--root', '/home/me/My Documents']],
  ['a pasted JSON array', ' ["/my files/server.js", "--port", "1"] ', ['/my files/server.js', '--port', '1']],
  ['nothing', '  \n ', []],
] as const;

for (const [name, text, args] of accepted) {
  it(`adds a stdio server from ${name}`, async (test) => {
    const { added } = await submitStdio(test, text);
    assert.deepEqual((added as { args: string[] }[]).map((input) => input.args), [args]);
  });
}

for (const text of ['["unclosed"', '["a", 2]', '[not json]']) {
  it(`saves nothing and says why for ${text}`, async (test) => {
    const { added, alert } = await submitStdio(test, text);
    assert.deepEqual(added, []);
    assert.equal(alert, 'Enter one argument per line, or a JSON array of strings.');
  });
}
