import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act, type ComponentProps, type ReactNode } from 'react';

const useT = () => (key: string) => key;

async function mount(t: TestContext) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element,
    Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals, { React });
  t.mock.method(console, 'warn', () => undefined);
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  t.after(async () => {
    await act(async () => root.unmount());
    for (const key of [...Object.keys(globals), 'React']) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  const render = (node: ReactNode) => act(async () => root.render(node));
  const button = () => [...host.querySelectorAll('button')].find((item) => item.textContent === 'Retry');
  return { host, render, button };
}

test('the chat notices offer to load again only when there is something to load', async (t) => {
  const view = await mount(t);
  const { ChatNotices } = await import('../react/ChatPanel.js');
  let loads = 0;
  await view.render(<ChatNotices ui={{ useT }} notices={['Could not load your chats.']} retry={() => { loads += 1; }} />);
  await act(async () => view.button()!.click());
  assert.equal(loads, 1);
  await view.render(<ChatNotices ui={{ useT }} notices={['Could not rename the conversation.']} />);
  assert.equal(view.button(), undefined);
});

test('the memory page reads its summary again after a failed load, but not after a failed save', async (t) => {
  const view = await mount(t);
  const { default: MemoryPage } = await import('../react/MemoryPage.js');
  const { useMemoryView } = await import('../react/memory-view.js');
  let reads = 0;
  let answer!: (summary: { saved: number; pending: number; recall: { used: number; limit: number } }) => void;
  const readSummary = () => {
    reads += 1;
    return reads === 1 ? Promise.reject(new Error('offline')) : new Promise<Parameters<typeof answer>[0]>((resolve) => { answer = resolve; });
  };
  const bridge = { list: async () => ({ entries: [], nextOffset: null }), onChanged: () => () => {} };
  let save!: () => Promise<boolean>;
  const ui = { useT, PageHeading: () => null, IconButton: () => null, EmptyState: () => null, useChatTitles: () => [],
    useMemoryView: () => {
      const memory = useMemoryView({ bridge: bridge as never, readSummary, tab: 'saved', onTabChange: () => {},
        runMutation: async () => { throw new Error('read only'); } });
      save = () => memory.mutate({ input: { action: 'delete', id: 'one' } });
      return memory;
    } };
  await view.render(<MemoryPage bridge={bridge as never} ui={ui as unknown as ComponentProps<typeof MemoryPage>['ui']} />);
  await act(async () => view.button()!.click());
  assert.equal(view.button(), undefined, 'no second load while one runs');
  await act(async () => answer({ saved: 1, pending: 0, recall: { used: 0, limit: 2200 } }));
  assert.equal(reads, 2);
  await act(async () => { await save(); });
  assert.match(view.host.querySelector('[role="alert"]')!.textContent!, /./u);
  assert.equal(view.button(), undefined);
});
