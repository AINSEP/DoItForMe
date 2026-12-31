import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, useState } from 'react';
import { JSDOM } from 'jsdom';
import { cliAccessKeys, type CliAccess } from '@difm/contracts';
import { ChatBehaviorSettings } from '../react/ChatBehaviorSettings.js';

/** On the open Agent permissions tab: everything on with the master switch, then one capability off. */
async function switchCliAccess(host: Element, asked: CliAccess[]) {
  // Jini shows the subagents switch on the Agent behavior tab; this tab has the master and every other one.
  const switches = () => [...host.querySelectorAll<HTMLInputElement>('[role="switch"]')];
  const checked = () => switches().map((input) => input.checked);
  // The host hands in every switch as it applies; none here is on. All are editable.
  assert.deepEqual(checked(), Array(cliAccessKeys.length).fill(false));
  assert.equal(switches().some((input) => input.disabled), false);
  assert.match(host.textContent ?? '', /Commands and file changes run without an approval card\./u);
  await act(async () => switches()[0]!.click());
  assert.deepEqual(asked.at(-1), Object.fromEntries(cliAccessKeys.map((key) => [key, true])));
  assert.deepEqual(checked(), Array(cliAccessKeys.length).fill(true));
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
  const label = (input: HTMLInputElement) => input.labels?.[0]?.textContent;
  assert.deepEqual(switches.map(label), ['Stop the AI when I close the chat', 'Use multiple agents']);
  // The master switch turned it on too, and it still changes that one capability alone.
  assert.equal(switches[1]?.checked, true);
  await act(async () => switches[1]!.click());
  assert.deepEqual(asked.at(-1), { subagents: false });
  assert.equal(switches[1]?.checked, false);
  assert.deepEqual(seen, []);
  assert.equal(switches[0]?.checked, false);
  await act(async () => switches[0]!.click());
  assert.deepEqual(seen, [true]);
  assert.equal(switches[0]?.checked, true);
});
