import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createNavModel, DIFM_PANELS, HOME_PANEL_ID } from '@difm/contracts';
import type { CommandPaletteProps } from './command-palette.tsx';

const translate = (key: string) => key;
const useTHook = () => translate;
const pluginPanel = {
  id: 'plugin/habits', description: 'Habits', render: { title: 'Habit log', summary: '' },
  nav: { label: 'Habit log', group: 'Custom', order: 1, icon: '' },
};
const groupsOf = (panels: typeof DIFM_PANELS) => createNavModel({ panels, defaultPanelId: HOME_PANEL_ID }).groups;

async function mount(test: TestContext, props: Partial<CommandPaletteProps> = {}) {
  const { window } = new JSDOM('<main><button id="before">Before</button><div id="root"></div></main>', { url: 'http://localhost/#/chat' });
  const { document } = window;
  // JSDOM does no layout, so it has nothing to scroll.
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const globals = { window, document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { CommandPaletteLauncher } = await import('./command-palette.tsx');
  const root = createRoot(document.getElementById('root')!);
  test.after(async () => {
    await act(async () => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const render = async (next: Partial<CommandPaletteProps> = {}) => {
    await act(async () => root.render(createElement(CommandPaletteLauncher, {
      groups: groupsOf(DIFM_PANELS), commandBridge: false, useTHook, ...props, ...next,
    })));
  };
  await render();
  const key = async (target: EventTarget, init: KeyboardEventInit) => {
    const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    await act(async () => { target.dispatchEvent(event); });
    return event;
  };
  const shortcut = () => key(document.body, { key: 'P', metaKey: true, shiftKey: true });
  const input = () => document.querySelector<HTMLInputElement>('.jini-command-palette__input');
  const names = () => [...document.querySelectorAll('.jini-command-palette-row__name')].map((row) => row.textContent);
  const pick = async (name: string) => {
    const row = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((option) => option.querySelector('.jini-command-palette-row__name')?.textContent === name);
    assert.ok(row, name);
    await act(async () => row.click());
  };
  return { window, document, render, key, shortcut, input, names, pick };
}

it('opens on the shortcut, and Escape closes it, marks the key handled and returns focus', async (test) => {
  const { document, key, shortcut, input } = await mount(test);
  const before = document.getElementById('before')!;
  before.focus();
  assert.equal(input(), null);
  assert.equal((await shortcut()).defaultPrevented, true);
  assert.equal(document.activeElement, input());
  const escape = await key(input()!, { key: 'Escape' });
  assert.equal(escape.defaultPrevented, true);
  assert.equal(input(), null);
  assert.equal(document.activeElement, before);
});

it('stays closed while a workspace dialog is open', async (test) => {
  const { document, shortcut, input } = await mount(test);
  const modal = document.createElement('div');
  modal.setAttribute('data-preview-modal-backdrop', '');
  document.body.append(modal);
  assert.equal((await shortcut()).defaultPrevented, false);
  assert.equal(input(), null);
});

it('goes to the picked page and closes', async (test) => {
  const { window, shortcut, input, pick } = await mount(test);
  await shortcut();
  await pick('Settings');
  assert.equal(window.location.hash, '#/settings');
  assert.equal(input(), null);
});

it('lists the pages in the navigation list, as that list changes', async (test) => {
  const { render, shortcut, names } = await mount(test);
  await shortcut();
  assert.ok(!names().includes('Habit log'));
  await render({ groups: groupsOf([...DIFM_PANELS, pluginPanel]) });
  assert.ok(names().includes('Habit log'));
  await render();
  assert.ok(!names().includes('Habit log'));
});

it('offers the assistant actions only where the window can do them', async (test) => {
  let chats = 0;
  const { render, shortcut, names, pick } = await mount(test);
  await shortcut();
  assert.ok(!names().includes('New chat'));
  assert.ok(!names().includes('Open or close the assistant'));
  await render({ newChat: () => { chats += 1; }, toggleAssistant: () => {} });
  assert.ok(names().includes('Open or close the assistant'));
  await pick('New chat');
  assert.equal(chats, 1);
});
