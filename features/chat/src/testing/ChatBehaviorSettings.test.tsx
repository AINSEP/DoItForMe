import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, useState } from 'react';
import { JSDOM } from 'jsdom';
import { cliAccessKeys, type CliAccess } from '@difm/contracts';
import { ChatBehaviorSettings } from '../react/ChatBehaviorSettings.js';

/** On the open Agent permissions tab: everything on with the master switch, then one capability off. */
async function switchCliAccess(host: Element, asked: CliAccess[]) {
  const switches = () => [...host.querySelectorAll<HTMLInputElement>('[role="switch"]')];
  const checked = () => switches().map((input) => input.checked);
  // Off to begin with: the master switch and one row per capability, all editable.
  assert.deepEqual(checked(), Array(cliAccessKeys.length + 1).fill(false));
  assert.equal(switches().some((input) => input.disabled), false);
  assert.match(host.textContent ?? '', /Commands and file changes run on this computer without an approval card\./u);
  await act(async () => switches()[0]!.click());
  assert.deepEqual(asked.at(-1), Object.fromEntries(cliAccessKeys.map((key) => [key, true])));
  assert.deepEqual(checked(), Array(cliAccessKeys.length + 1).fill(true));
  await act(async () => switches()[1]!.click());
  assert.deepEqual(asked.at(-1), { shell: false });
  assert.deepEqual(checked().slice(0, 3), [false, false, true]);
}

test('chat settings turn CLI access on and off, and the behavior tab changes only stop-on-exit', async (t) => {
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
  const asked: CliAccess[] = [];
  function Settings() {
    const [on, setOn] = useState(false);
    const [access, setAccess] = useState<CliAccess>({});
    return <ChatBehaviorSettings ui={{
      useT: () => (text) => text,
      IconButton: ({ label, onClick }) => <button type="button" onClick={onClick} aria-label={label} />,
    }} history={{ open: true, toggle: () => assert.fail('display preference changed') }}
      stopOnExit={{ on, onChange: (input) => { seen.push(input.on); setOn(input.on); } }}
      cliAccess={{ access, onChange: (updates) => { asked.push(updates); setAccess((old) => ({ ...old, ...updates })); } }} />;
  }
  await act(async () => root.render(<Settings />));
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Chat settings"]')!.click());
  const tab = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((item) => item.textContent === name);
  const permissions = tab('Agent permissions');
  assert.ok(permissions);
  await act(async () => permissions.click());
  await switchCliAccess(host, asked);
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
