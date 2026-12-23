import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { InstalledPackage } from '@difm/contracts';
import type { ExtensionUi } from '../react/ui.ts';

const ui = {
  useT: () => (key: string) => key,
  usePluginText: () => (key: string) => key,
  readBridge: () => undefined,
} as unknown as ExtensionUi;

const plugin = (id: string, extra: object) => ({ id, name: id, enabled: true, bundled: true, ...extra }) as unknown as InstalledPackage;
const installed = [
  plugin('weather', { contributions: { displayName: 'Weather', chatTools: { forecast: 'Get the forecast' } } }),
  plugin('mail', { contributions: { actions: { send_now: { label: 'Send a message' } } } }),
  plugin('untitled', {}),
  plugin('off', { enabled: false, contributions: { chatTools: { x: 'X' } } }),
  plugin('sideloaded', { bundled: undefined, contributions: { chatTools: { x: 'X' } } }),
];

it('offers routable plugins by name and submits the chosen tool by its internal name', async (test) => {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/settings' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { PluginToolFields, usePluginChoices } = await import('../react/action-modes/PluginToolFields.tsx');
  const root = createRoot(document.querySelector('main')!);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const useInstalled = (() => ({ packages: installed })) as unknown as NonNullable<Parameters<typeof usePluginChoices>[0]['useInstalledPackagesHook']>;
  function Form() {
    const plugins = usePluginChoices({ ui, useInstalledPackagesHook: useInstalled });
    return React.createElement('form', null, React.createElement(PluginToolFields, { ui, plugins }));
  }
  await React.act(async () => root.render(React.createElement(Form)));

  const select = document.querySelector('select[name="plugin"]') as HTMLSelectElement;
  assert.deepEqual([...select.options].map((option) => option.textContent), ['None', 'Weather', 'mail']);
  assert.equal(document.querySelector('select[name="tool"]'), null);
  await React.act(async () => { select.value = 'mail'; select.dispatchEvent(new window.Event('change', { bubbles: true })); });
  const tool = document.querySelector('select[name="tool"]') as HTMLSelectElement;
  assert.equal(tool.options[0]?.textContent, 'Send a message');
  assert.equal(tool.value, 'send_now');
});
