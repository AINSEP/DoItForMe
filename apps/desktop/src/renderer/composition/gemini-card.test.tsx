import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act } from 'react';

it('a failed Set up says what to do next, without the raw error', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost/#/settings' });
  Object.assign(globalThis, { React, window, document: window.document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const { AgentSettings } = await import('@difm/extensions/react');
  const ui = {
    useT: () => (key: string) => key, Glyph: () => null, mark: () => ({}),
    usePicker: () => ({ selection: undefined, changeSelection: () => {}, saveError: false }),
    usePageTab: () => ({ tab: 'execution', onTabChange: () => {} }),
    readEngines: async (id: string) => [{ id, status: 'ok', launchPath: '/bin/' + id }],
    readGemini: async () => ({ state: 'setup-required', canSetup: true }),
    setupGemini: async () => { throw new Error('/home/someone/.gemini/config/mcp_config.json is taken'); },
    readUsage: async () => ({}),
  };
  const root = createRoot(window.document.querySelector('main')!);
  test.after(async () => { await act(async () => root.unmount()); window.close(); });
  const inventory = { agents: [], loading: false, error: null, rescan: async () => {} };
  await act(async () => root.render(<AgentSettings inventory={inventory} canScan ui={ui as never} />));
  for (let turn = 0; turn < 5; turn++) await act(async () => { await nextTurn(); });
  await act(async () => window.document.querySelector<HTMLButtonElement>('button[aria-label="Set up Gemini tools"]')!.click());
  await act(async () => { await nextTurn(); });
  const text = window.document.body.textContent ?? '';
  assert.match(text, /then select Set up again/u);
  assert.doesNotMatch(text, /mcp_config|\/home\//u);
});

it('says one thing, and names what is switched on beside it', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost/#/settings' });
  Object.assign(globalThis, { React, window, document: window.document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const { AgentSettings } = await import('@difm/extensions/react');
  const ui = {
    useT: () => (key: string) => key, Glyph: () => null, mark: () => ({}),
    usePicker: () => ({ selection: undefined, changeSelection: () => {}, saveError: false }),
    usePageTab: () => ({ tab: 'execution', onTabChange: () => {} }),
    readEngines: async (id: string) => [{ id, status: 'ok', launchPath: '/bin/' + id }],
    readGemini: async () => ({ state: 'conflict', canSetup: true, others: ['search', 'notes'] }),
    setupGemini: async () => ({ state: 'conflict', canSetup: true }),
    readUsage: async () => ({}),
  };
  const root = createRoot(window.document.querySelector('main')!);
  test.after(async () => { await act(async () => root.unmount()); window.close(); });
  const inventory = { agents: [], loading: false, error: null, rescan: async () => {} };
  await act(async () => root.render(<AgentSettings inventory={inventory} canScan ui={ui as never} />));
  for (let turn = 0; turn < 5; turn++) await act(async () => { await nextTurn(); });
  const texts = (selector: string) => [...window.document.querySelectorAll(selector)].map((node) => node.textContent);
  assert.deepEqual(texts('.difm-cli-tools p'), ['Disable other Antigravity MCP servers and hooks to connect Gemini tools.']);
  assert.deepEqual(texts('.difm-cli-tools li'), ['search', 'notes']);
});
