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
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost/' + hash, pretendToBeVisual: true });
  const reads: FeedInput[] = [];
  const invoke = async ({ operation, input }: { operation?: string; name?: string; id?: string; input: FeedInput }) => {
    if (!('offset' in input)) return undefined;
    reads.push(input);
    return { events: [entry], nextOffset: 30, pendingCount: 0, operation };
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
  const go = async (next: string) => { await act(async () => { window.location.hash = next; }); await settle(); };
  const shown = () => host.querySelector('[role="group"] [aria-pressed="true"]')?.textContent;
  return { window, host, press, go, settle, shown, last: () => reads.at(-1)! };
}

test('a click, the assistant, a reload and Back agree on the Learning tab', async (context) => {
  const page = await mount(context, '#/learning?tab=feed');
  assert.equal(page.shown(), 'Feed', 'a reload keeps the tab in the address');
  await page.press('Tidy-up');
  assert.equal(page.window.location.hash, '#/learning?tab=tidy-up');
  assert.equal(page.last().kind, 'curator');
  await page.go('#/learning?tab=needs-review');
  assert.equal(page.shown(), 'Needs review', 'an address change from the assistant switches the page');
  assert.equal(page.last().status, 'pending');
  await act(async () => page.window.history.back());
  await page.settle();
  assert.equal(page.shown(), 'Tidy-up');
});

test('a tab change from the address resets paging and the open entry', async (context) => {
  const page = await mount(context, '#/learning?tab=feed');
  await page.press('Next');
  assert.equal(page.last().offset, 30);
  await act(async () => page.host.querySelector<HTMLButtonElement>('.difm-learning-row')!.click());
  assert.ok(page.host.querySelector('.difm-learning-row[aria-pressed="true"]'));
  await page.go('#/learning?tab=needs-review');
  assert.equal(page.last().offset, 0);
  assert.equal(page.host.querySelector('.difm-learning-row[aria-pressed="true"]'), null);
});

test('the tidy-up tab is a section the assistant can choose', () => {
  assert.equal(readWorkspaceContext('#/learning?tab=tidy-up')?.section, 'tidy-up');
});
