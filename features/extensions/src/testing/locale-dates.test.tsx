import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act, type ComponentProps } from 'react';

test('the action mode audit writes times in the language chosen in the app', async (t) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element,
    Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals, { React });
  const { createRoot } = await import('react-dom/client');
  const { ActionModeAudit } = await import('../react/action-modes/ActionModeViews.js');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  t.after(async () => {
    await act(async () => root.unmount());
    for (const key of [...Object.keys(globals), 'React']) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  const at = Date.UTC(2026, 2, 5, 12);
  const key = (text: string) => text;
  const ui = { useT: () => key, useI18n: () => ({ t: key, locale: 'ja-JP' }), readBridge: () => ({ actionModes: {} }) };
  const value = { entries: [{ at, mode: 'computer', target: 'a', operation: 'b', outcome: 'completed', runId: 'r' }], runs: [] };
  await act(async () => root.render(<ActionModeAudit ui={ui as unknown as ComponentProps<typeof ActionModeAudit>['ui']}
    useActionDataHook={(() => ({ value, failed: false })) as never} />));
  assert.equal(host.querySelector('time')!.textContent, new Date(at).toLocaleString('ja-JP'));
});
