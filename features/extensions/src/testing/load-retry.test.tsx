import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act, type ComponentType } from 'react';

const useT = () => (key: string) => key;

/** Renders a screen whose first read fails and whose second one waits for the test. */
async function failingScreen(t: TestContext, render: (ui: never) => Promise<React.ReactNode>) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element,
    Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals, { React });
  let reads = 0;
  const bridge = { onChanged: () => () => {}, run: () => {
    reads += 1;
    return reads === 1 ? Promise.reject(new Error('offline')) : new Promise(() => {});
  } };
  const ui = { useT, useI18n: () => ({ t: useT(), locale: 'en-US' }), readBridge: () => ({ actionModes: bridge }) } as never;
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  t.after(async () => {
    await act(async () => root.unmount());
    for (const key of [...Object.keys(globals), 'React']) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  const node = await render(ui);
  await act(async () => root.render(node));
  const button = () => [...host.querySelectorAll('button')].find((item) => item.textContent === 'Retry');
  assert.ok(button(), 'a failed load offers to try again');
  await act(async () => button()!.click());
  assert.equal(reads, 2);
  assert.equal(button(), undefined, 'no second load while one runs');
}

type Screen = ComponentType<{ ui: never }>;

test('the action mode audit can be read again after a failure', async (t) => {
  await failingScreen(t, async (ui) => {
    const { ActionModeAudit } = await import('../react/action-modes/ActionModeViews.js');
    const Audit = ActionModeAudit as Screen;
    return <Audit ui={ui} />;
  });
});

test('the action mode settings can be read again after a failure', async (t) => {
  await failingScreen(t, async (ui) => {
    const { ActionModeSettings } = await import('../react/action-modes/ActionModeSettings.js');
    const Settings = ActionModeSettings as Screen;
    return <Settings ui={ui} />;
  });
});

test('runtime details can be read again after a failure', async (t) => {
  await failingScreen(t, async (ui) => {
    const { RuntimeControls } = await import('../react/action-modes/RuntimeControls.js');
    return <RuntimeControls ui={ui} id="computer-use" />;
  });
});
