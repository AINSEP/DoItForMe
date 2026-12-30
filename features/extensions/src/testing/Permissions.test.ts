import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { InstalledPackage } from '@difm/contracts';
import type { ExtensionUi } from '../react/ui.ts';

const plugin = (id: string, displayName: string, extra: object = {}) =>
  ({ id, name: id, mcpServers: [], contributions: { displayName, chatTools: { run: 'Run' } }, ...extra }) as unknown as InstalledPackage;
const installed = [plugin('weather', 'Weather'), plugin('mail', 'Mail'), plugin('theme', 'Theme', { contributions: { displayName: 'Theme' } })];
const connections = [{ id: 'aaaa-1111', label: 'My tracker' }, { id: 'bbbb-2222', label: 'Managed', pluginManaged: true }];

function makeUi(list: () => Promise<unknown>) {
  const bridge = { plugins: { searchCatalog: async () => [
    { id: 'gone-app-other', name: 'Wrong app' }, { id: 'old-mail', name: 'Archived Mail' },
  ] }, mcp: { list } };
  return { useT: () => (key: string, values?: { target?: string; name?: string }) => key.replace('{target}', values?.target ?? '').replace('{name}', values?.name ?? ''),
    usePluginText: () => (key: string) => key, readBridge: () => bridge } as unknown as ExtensionUi;
}

async function mount(test: TestContext, { values, list = async () => connections }: { values: string[]; list?: () => Promise<unknown> }) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/settings' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { PluginPermissions, useAllowableApps } = await import('../react/action-modes/Permissions.tsx');
  const root = createRoot(document.querySelector('main')!);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const useInstalled = (() => ({ packages: installed, error: '', retry: () => {} })) as unknown as NonNullable<Parameters<typeof useAllowableApps>[0]['useInstalledPackagesHook']>;
  const useApps: typeof useAllowableApps = ({ ui }) => useAllowableApps({ ui, useInstalledPackagesHook: useInstalled });
  const changes: [string, boolean][] = [];
  const change = (target: string, allowed: boolean) => { changes.push([target, allowed]); };
  await React.act(async () => root.render(React.createElement(PluginPermissions, { ui: makeUi(list), values, change, useAllowableAppsHook: useApps })));
  const choose = (value: string) => React.act(async () => {
    const select = document.querySelector('select')!;
    select.value = value;
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  const type = (value: string) => React.act(async () => {
    const input = document.querySelector('input')!;
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const submit = () => React.act(async () => {
    document.querySelector('form')!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  const texts = (selector: string) => [...document.querySelectorAll(selector)].map((node) => node.textContent);
  return { document, changes, choose, type, submit, texts };
}

it('offers plugins and integrations by name and allows the chosen one by its ID', async (test) => {
  const view = await mount(test, { values: ['weather', 'gone-app'] });
  assert.deepEqual(view.texts('li span'), ['Weather', 'gone-app (Not installed)']);
  assert.equal(view.document.querySelector('li button')?.getAttribute('aria-label'), 'Revoke access to Weather');
  assert.deepEqual(view.texts('option'), ['Choose one', 'Mail', 'My tracker', 'Not in the list']);
  await view.submit();
  assert.deepEqual(view.changes, []);
  await view.choose('aaaa-1111');
  await view.submit();
  assert.deepEqual(view.changes, [['aaaa-1111', true]]);
});

it('accepts a typed ID only when it could match a request', async (test) => {
  const view = await mount(test, { values: [] });
  await view.choose('not-in-the-list:');
  await view.type('Google Calendar');
  await view.submit();
  assert.deepEqual(view.changes, []);
  assert.match(view.document.querySelector('[role="alert"]')!.textContent!, /not a valid ID/u);
  await view.type(' google-calendar ');
  await view.submit();
  assert.deepEqual(view.changes, [['google-calendar', true]]);
});

it('says when a list cannot be read and keeps saved permissions and the form', async (test) => {
  const view = await mount(test, { values: ['aaaa-1111'], list: () => Promise.reject(new Error('offline')) });
  assert.deepEqual(view.texts('li span'), ['aaaa-1111']);
  assert.deepEqual(view.texts('[role="alert"]'), ['Could not load the list of plugins and integrations.']);
  assert.deepEqual(view.texts('option'), ['Choose one', 'Weather', 'Mail', 'Not in the list']);
});

it('reads a failed list again when asked', async (test) => {
  let reads = 0;
  const view = await mount(test, { values: [], list: async () => { reads += 1; if (reads === 1) throw new Error('offline'); return connections; } });
  await React.act(async () => { [...view.document.querySelectorAll('button')].find((button) => button.textContent === 'Retry')!.click(); });
  assert.deepEqual(view.texts('[role="alert"]'), []);
  assert.ok(view.texts('option').includes('My tracker'));
});

it('names an absent catalog plugin without offering it or changing the saved revoke target', async (test) => {
  const view = await mount(test, { values: ['old-mail'] });
  assert.deepEqual(view.texts('li span'), ['Archived Mail (Not installed)']);
  assert.ok(!view.texts('option').includes('Archived Mail'));
  await React.act(async () => view.document.querySelector<HTMLButtonElement>('li button')!.click());
  assert.deepEqual(view.changes, [['old-mail', false]]);
});
