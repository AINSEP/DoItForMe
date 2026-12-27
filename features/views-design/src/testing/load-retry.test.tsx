import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act, type ComponentProps, type ReactNode } from 'react';

async function mount(t: TestContext) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element,
    Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals, { React });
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

const failsOnce = (reads: { count: number }) => () => {
  reads.count += 1;
  return reads.count === 1 ? Promise.reject(new Error('offline')) : new Promise<never>(() => {});
};

test('the canvas can be loaded again after a failure', async (t) => {
  const view = await mount(t);
  const { CanvasBoard } = await import('../react/playground/Canvas.js');
  const reads = { count: 0 };
  const canvas = { list: failsOnce(reads), onChanged: () => () => {} };
  const ui = { t: (key: string) => key, useSavedCharts: () => ({}) };
  await view.render(<CanvasBoard ui={ui as unknown as ComponentProps<typeof CanvasBoard>['ui']} canvas={canvas as never}
    useCardActionsHook={(() => ({ toasts: {} })) as never} />);
  await act(async () => view.button()!.click());
  assert.equal(reads.count, 2);
  assert.equal(view.button(), undefined, 'no second load while one runs');
});

test('the worksheet list can be read again after a failure', async (t) => {
  const view = await mount(t);
  const { useWorksheetNames } = await import('../react/playground/chart-queries.js');
  const reads = { count: 0 };
  const sheets = { request: failsOnce(reads) };
  let state!: ReturnType<typeof useWorksheetNames>;
  function Probe() { state = useWorksheetNames(sheets as never, 'one'); return null; }
  await view.render(<Probe />);
  assert.equal(state.error, true);
  await act(async () => state.retry());
  assert.equal(reads.count, 2);
  assert.equal(state.error, false);
});
