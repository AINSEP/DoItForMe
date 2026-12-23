import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { SettingsMenu } from './components/SettingsMenu.tsx';

type Props = React.ComponentProps<typeof SettingsMenu>;

it('checks for updates from quick settings and offers the release page', async (test) => {
  const { window } = new JSDOM('', { url: 'http://localhost/' });
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(async () => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  const calls: [string, unknown][] = [];
  let reply: unknown = { status: 'available', installed: '1.0.0', latest: '1.1.0' };
  const run = (async (id: string, input: unknown) => { calls.push([id, input]); return id === 'app.checkUpdates' ? reply : undefined; }) as Props['run'];
  const useTranslate = (() => (text: string, values?: Record<string, string>) =>
    text.replace(/\{(\w+)\}/gu, (_, name: string) => values![name]!)) as Props['useTranslate'];
  await React.act(async () => root.render(React.createElement(SettingsMenu, { theme: 'light', font: 'inter', locale: 'en', run, useTranslate,
    useMemory: (() => undefined) as unknown as Props['useMemory'],
    onThemeChange() {}, onFontChange() {}, onLocaleChange() {} })));
  const press = (text: string) => React.act(async () => {
    const button = [...document.querySelectorAll('button')].find((entry) => (entry.getAttribute('aria-label') ?? entry.textContent) === text);
    assert.ok(button, text);
    button.click();
  });
  const status = () => document.querySelector('.difm-settings-update [role="status"]')!.textContent;

  await press('Settings');
  await press('Check for updates');
  await press('View version 1.1.0 on GitHub');
  assert.deepEqual(calls, [['app.checkUpdates', {}], ['chat.openPublicLink', { url: 'https://github.com/AINSEP/DoItForMe/releases/latest' }]]);
  reply = { status: 'unpublished', installed: '1.0.0', latest: null };
  await press('Check for updates');
  assert.equal(status(), 'No releases have been published yet.');
});
