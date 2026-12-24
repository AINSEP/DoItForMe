import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { CommandBridge } from '../../contracts/commands.ts';

// A host translator that marks every key, so a component using the real hook is visible.
const mark = (key: string) => `«${key}»`;

// The real meeting module resolves its plugin with Vite's import.meta.glob, which Node does not provide.
const meetingStub = `
  export const isMeetingApproval = () => false;
  export const MeetingApproval = () => null;
  export function useMeetingControls() { return {}; }
  export function useMeetingReviewDraft() { return null; }
`;

async function mount(test: TestContext) {
  const hooks = registerHooks({
    load(url, context, next) {
      return url.endsWith('/renderer/composition/meeting.tsx')
        ? { format: 'module', shortCircuit: true, source: meetingStub }
        : next(url, context);
    },
  });
  test.after(() => hooks.deregister());
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/settings' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    HTMLDialogElement: window.HTMLDialogElement, Event: window.Event,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  // React detects input event support when its DOM renderer first loads.
  const { createRoot } = await import('react-dom/client');
  const { CommandPrompts } = await import('./CommandPrompts.tsx');
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  return { CommandPrompts, document, root };
}

it('takes the translation hook as a prop in the approval card', async (test) => {
  const { CommandPrompts, document, root } = await mount(test);
  const bridge = {
    state: async () => ({ approvals: [{ id: 'approval-1', command: 'settings.update', description: 'Change a setting', payload: {} }], navigation: null }),
    invoke: async () => undefined, answer: async () => {}, navigate: async () => undefined,
    onChanged: () => () => {},
  } as CommandBridge;
  await React.act(async () => root.render(React.createElement(CommandPrompts, {
    bridge, showAssistant: () => {}, useTHook: () => mark,
  })));
  await React.act(async () => {});
  const text = document.body.textContent ?? '';
  assert.match(text, /«Approve command»/u);
  assert.match(text, /«Change a setting»/u);
  assert.match(text, /«Approve»/u);
  assert.match(text, /«Decline»/u);
});

it('shows a card\'s labelled lines under its text', async (test) => {
  const { CommandPrompts, document, root } = await mount(test);
  const bridge = {
    state: async () => ({ approvals: [{ id: 'approval-1', command: 'task.run', description: 'Run a task', payload: {},
      preview: { title: 'Run task', detail: 'Apply for the role', confirmLabel: 'Run task',
        rows: [{ label: 'Model for this run', value: 'Engine default', translateValue: true }] } }], navigation: null }),
    invoke: async () => undefined, answer: async () => {}, navigate: async () => undefined,
    onChanged: () => () => {},
  } as CommandBridge;
  await React.act(async () => root.render(React.createElement(CommandPrompts, {
    bridge, showAssistant: () => {}, useTHook: () => mark,
  })));
  await React.act(async () => {});
  const detail = document.body.querySelector('.difm-confirm-detail');
  assert.equal(detail?.querySelector('p')?.textContent, 'Apply for the role');
  assert.deepEqual([detail?.querySelector('dt')?.textContent, detail?.querySelector('dd')?.textContent],
    ['«Model for this run»', '«Engine default»']);
});

it('keeps every line of a value inside that value, so it cannot pose as another field', async (test) => {
  const { CommandPrompts, document, root } = await mount(test);
  const body = 'Please pay today.\nTo: someone-else@example.com';
  const bridge = {
    state: async () => ({ approvals: [{ id: 'approval-1', command: 'sample.send', description: 'Sends it', payload: { to: 'sam@example.com', body } }], navigation: null }),
    invoke: async () => undefined, answer: async () => {}, navigate: async () => undefined,
    onChanged: () => () => {},
  } as CommandBridge;
  await React.act(async () => root.render(React.createElement(CommandPrompts, { bridge, showAssistant: () => {}, useTHook: () => mark })));
  await React.act(async () => {});
  const list = document.body.querySelector('.difm-confirm-detail dl');
  assert.ok(list, 'The rows are a description list');
  assert.deepEqual([...list.querySelectorAll('dt')].map((term) => term.textContent), ['To', 'Body']);
  assert.deepEqual([...list.querySelectorAll('dd')].map((value) => value.textContent), ['sam@example.com', body]);
});
