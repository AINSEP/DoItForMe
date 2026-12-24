import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act } from 'react';

it('shows one Playground: the app canvas, with no second developer copy under it', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost/#/playground' });
  Object.assign(globalThis, { React, window, document: window.document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const changed = () => () => {};
  Object.assign(window, { difm: {
    library: { request: async () => ({ items: [] }) }, sheets: { request: async () => ({ workbooks: [] }) },
    appData: { listCharts: async () => [], onChartsChanged: changed },
    commands: { invoke: async () => ({ columns: 24, cards: [] }) },
  } });
  const { createRoot } = await import('react-dom/client');
  const { Playground } = await import('./playground.tsx');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  test.after(async () => { await act(async () => root.unmount()); window.close(); });
  await act(async () => root.render(<Playground />));
  for (let turn = 0; turn < 5; turn++) await act(async () => { await nextTurn(); });
  assert.match(host.textContent ?? '', /The canvas is empty/u);
  assert.doesNotMatch(host.textContent ?? '', /Developer playground/u);
});
