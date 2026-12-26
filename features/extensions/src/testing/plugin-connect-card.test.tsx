import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act } from 'react';
import type { ComponentProps } from 'react';

test('clicking a plugin sign-in with missing keys explains the refusal beside the button', async (t) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { window, document: window.document, React, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { PackageList } = await import('../react/PackageList.tsx');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  t.after(async () => {
    await act(async () => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  const missing = 'Save the Gmail OAuth client ID and client secret in Add your API keys > Plugins first, then select Sign in with browser again.';
  const localized = 'Guarda las dos credenciales de Gmail y vuelve a iniciar sesión.';
  const text = (key: string) => key === missing ? localized : key;
  type Props = ComponentProps<typeof PackageList>;
  const ui = { useT: () => text, usePluginText: () => text, Glyph: () => null, ToggleSwitch: () => null,
    readBridge: () => undefined } as unknown as Props['ui'];
  const bridge = {
    list: async () => [{ id: 'gmail', name: 'Gmail', family: 'agent', enabled: true,
      mcpServers: [{ name: 'gmail', connectCard: { title: 'Gmail sign-in', description: 'Connect your account' } }] }],
    runConnect: async () => { throw new Error('[DIFM_HUMAN_REQUIRED] ' + missing + ' Complete it in the app.'); },
  } as unknown as Props['bridge'];
  await act(async () => root.render(<PackageList ui={ui} bridge={bridge} family="agent" downloaded={false} />));
  const button = [...host.querySelectorAll('button')].find((item) => item.textContent === 'Sign in with browser');
  assert.ok(button);
  await act(async () => button.click());
  assert.equal(button.parentElement?.querySelector('[role="alert"]')?.textContent, localized);
  assert.equal(host.querySelectorAll('[role="alert"]').length, 1);
});
