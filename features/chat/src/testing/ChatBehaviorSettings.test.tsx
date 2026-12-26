import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, useState } from 'react';
import { JSDOM } from 'jsdom';
import { ChatBehaviorSettings } from '../react/ChatBehaviorSettings.js';

test('the Agent behavior tab changes only the stop-on-exit setting', async (t) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { window, document: window.document, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  t.after(async () => {
    await act(async () => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });

  const seen: boolean[] = [];
  function Settings() {
    const [on, setOn] = useState(false);
    return <ChatBehaviorSettings ui={{
      useT: () => (text) => text,
      IconButton: ({ label, onClick }) => <button type="button" onClick={onClick} aria-label={label} />,
    }} history={{ open: true, toggle: () => assert.fail('display preference changed') }}
      stopOnExit={{ on, onChange: (input) => { seen.push(input.on); setOn(input.on); } }} />;
  }
  await act(async () => root.render(<Settings />));
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Chat settings"]')!.click());
  const tab = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((item) => item.textContent === name);
  const permissions = tab('Agent permissions');
  assert.ok(permissions);
  await act(async () => permissions.click());
  assert.equal(host.querySelector<HTMLInputElement>('[role="switch"]')?.disabled, true);
  assert.match(host.textContent ?? '', /Full CLI access cannot be changed in this app yet\./u);
  const behavior = tab('Agent behavior');
  assert.ok(behavior);
  await act(async () => behavior.click());
  const switches = [...host.querySelectorAll<HTMLInputElement>('[role="switch"]')];
  assert.equal(switches.length, 1);
  assert.match(switches[0]?.labels?.[0]?.textContent ?? '', /stop AI chat/i);
  assert.equal(switches[0]?.checked, false);
  await act(async () => switches[0]!.click());
  assert.deepEqual(seen, [true]);
  assert.equal(switches[0]?.checked, true);
});
