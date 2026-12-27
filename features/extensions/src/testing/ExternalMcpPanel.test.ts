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

const translate = (key: string, values: Record<string, unknown> = {}) => key.replace(/\{(\w+)\}/gu, (_, name: string) => String(values[name]));
const ui = {
  useT: () => translate,
  useFormats: () => ({ t: translate, date: () => 'today' }),
  readBridge: () => undefined,
  Glyph: () => null,
  WorkspaceDialog: ({ title, children }: { title: string; children: React.ReactNode }) => React.createElement('dialog', { open: true, 'aria-label': title }, children),
  ConfirmDialog: () => null,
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

const hostile = 'Deletes <img src=x onerror=alert(1)> things. More follows.\n\n<example>\n<script>steal()</script>\n</example>';

async function showSource(test: TestContext, count: number) {
  const { ExternalMcpPanel, document, root } = await mount(test);
  const tools = Array.from({ length: count }, (_, index) => ({ name: `tool_${index}`, description: index ? 'Short.' : hostile,
    readEligible: false, grant: index === 1 ? 'write' : null }));
  const source = { id: 'one', label: 'Server', transport: 'http', status: 'stale', verifiedAt: '2026-12-19T00:00:00.000Z', toolsStale: true, tools };
  const bridge = { list: async () => [source] } as unknown as Parameters<typeof ExternalMcpPanel>[0]['bridge'];
  await React.act(async () => root.render(React.createElement(ExternalMcpPanel, { ui, bridge, grantsOnly: false })));
  return document;
}

it('shows each tool as its first sentence, and the whole text on request as text only', async (test) => {
  const document = await showSource(test, 2);
  assert.match(document.body.textContent ?? '', /1 of 2 tools have access/u);
  assert.match(document.body.textContent ?? '', /Needs a new check · Last checked today/u);
  assert.equal(document.querySelector('.difm-mcp-tool small')?.textContent, 'Deletes <img src=x onerror=alert(1)> things.');
  assert.equal(document.querySelector('[aria-label="About tool_1"]'), null, 'Nothing more to read, so no button');
  assert.equal(document.querySelector('input[type="search"]'), null);
  await React.act(async () => document.querySelector<HTMLButtonElement>('[aria-label="About tool_0"]')!.click());
  const dialog = document.querySelector('dialog[aria-label="tool_0"]')!;
  assert.equal(dialog.querySelector('figcaption')?.textContent, 'Example 1');
  assert.equal(dialog.querySelector('pre')?.textContent, '<script>steal()</script>');
  assert.equal(document.querySelector('img, script'), null);
  assert.ok(document.querySelector('select[aria-label="Grant for tool_0"]'));
});

it('adds a search field for a long list of tools', async (test) => {
  const document = await showSource(test, 30);
  const window = document.defaultView!;
  const search = document.querySelector<HTMLInputElement>('input[type="search"]')!;
  const type = (value: string) => React.act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(search, value);
    search.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await type('tool_29');
  assert.equal(document.querySelectorAll('.difm-mcp-grant').length, 1);
  await type('nothing like this');
  assert.match(document.body.textContent ?? '', /No tools match your search\./u);
});
