import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';
import { readWorkspaceContext } from '@difm/contracts';

type FeedInput = { status?: string; kind?: string; offset?: number };
const entry = { id: 'one', groupId: 'one', kind: 'memory', action: 'added', targetKey: 'memory-1', beforeText: null,
  afterText: 'Likes short answers', risk: 'safe', riskReasons: [], status: 'applied', trigger: 'chat', sourceRunId: null,
  sourceConversationId: null, sourceMessageId: null, createdAt: 0, decidedAt: null, undoOf: null, canUndo: true };

async function mount(test: TestContext, hash: string) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' + hash, pretendToBeVisual: true });
  const reads: FeedInput[] = [];
  const invoke = async ({ operation, input }: { operation?: string; name?: string; id?: string; input: FeedInput }) => {
    if (!('offset' in input)) return undefined;
    reads.push(input);
    return { events: [entry, { ...entry, id: 'two', afterText: 'Prefers mornings' }], nextOffset: 30, pendingCount: 0, operation };
  };
  Object.assign(window, { difm: { commands: { invoke } } });
  Object.assign(globalThis, { React, window, document: window.document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const { LearningPage } = await import('./composition/learning.tsx');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  test.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const memory = { onChanged: () => () => undefined };
  await act(async () => root.render(<React.Suspense fallback={null}><LearningPage memory={memory as never} /></React.Suspense>));
  await settle();
  const button = (name: string) => {
    const found = [...host.querySelectorAll('button')].find((item) => item.textContent === name || item.getAttribute('aria-label') === name);
    assert.ok(found, name);
    return found;
  };
  const press = async (name: string) => { await act(async () => button(name).click()); await settle(); };
  const go = async (next: string) => { await act(async () => { window.history.pushState(null, '', next); window.dispatchEvent(new window.PopStateEvent('popstate')); }); await settle(); };
  const shown = () => host.querySelector('[role="group"] [aria-pressed="true"]')?.textContent;
  return { window, host, press, go, settle, shown, last: () => reads.at(-1)! };
}

test('a click, the assistant, a reload and Back agree on the Learning tab', async (context) => {
  const page = await mount(context, '/learning?tab=feed');
  assert.equal(page.shown(), 'Feed', 'a reload keeps the tab in the address');
  await page.press('Tidy-up');
  assert.equal(page.window.location.pathname + page.window.location.search, '/learning?tab=tidy-up');
  assert.equal(page.last().kind, 'curator');
  await page.go('/learning?tab=needs-review');
  assert.equal(page.shown(), 'Needs review', 'an address change from the assistant switches the page');
  assert.equal(page.last().status, 'pending');
  await act(async () => page.window.history.back());
  await page.settle();
  assert.equal(page.shown(), 'Tidy-up');
});

test('a tab change from the address resets paging and the open entry', async (context) => {
  const page = await mount(context, '/learning?tab=feed');
  await page.press('Next');
  assert.equal(page.last().offset, 30);
  await act(async () => page.host.querySelector<HTMLButtonElement>('.difm-learning-row')!.click());
  assert.ok(page.host.querySelector('.difm-learning-row[aria-expanded="true"]'));
  await page.go('/learning?tab=needs-review');
  assert.equal(page.last().offset, 0);
  assert.equal(page.host.querySelector('.difm-learning-row[aria-expanded="true"]'), null);
});

test('an entry unfolds under its own row, one at a time, and folds away again', async (context) => {
  const page = await mount(context, '/learning?tab=feed');
  const rows = () => [...page.host.querySelectorAll<HTMLButtonElement>('.difm-learning-row')];
  const press = async (button: HTMLButtonElement) => { await act(async () => button.click()); await page.settle(); };
  const open = () => rows().map((row) => row.getAttribute('aria-expanded'));
  const details = () => [...page.host.querySelectorAll('[aria-label="Learning details"]')];
  await press(rows()[0]!);
  assert.deepEqual(open(), ['true', 'false']);
  const panel = page.window.document.getElementById(rows()[0]!.getAttribute('aria-controls')!)!;
  assert.ok(panel.contains(details()[0]!), 'the details are the panel the row controls');
  assert.ok(rows()[0]!.closest('li')!.contains(panel), 'the details sit in the same card as their row');
  assert.equal(rows()[0]!.closest('li')!.textContent!.match(/Likes short answers/gu)!.length, 1, 'the text is not shown twice');
  await press(rows()[1]!);
  assert.deepEqual(open(), ['false', 'true']);
  assert.equal(details().length, 1);
  await press(rows()[1]!);
  assert.deepEqual(open(), ['false', 'false']);
  await press(rows()[0]!);
  await page.press('Close details');
  assert.equal(details().length, 0);
  assert.equal(page.window.document.activeElement, rows()[0], 'closing returns to the row');
});

test('the tidy-up tab is a section the assistant can choose', () => {
  assert.equal(readWorkspaceContext('/learning?tab=tidy-up')?.section, 'tidy-up');
});
