import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useChartSearch } from '../react/playground/canvas-hooks.ts';

test('a failed saved chart search runs again when asked', async (t) => {
  const { window } = new JSDOM('<main></main>');
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const root = createRoot(window.document.body);
  t.after(async () => {
    await React.act(async () => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  let calls = 0;
  const canvas = { search: async () => { if (++calls === 1) throw new Error('offline'); return []; } } as never;
  const seen: ReturnType<typeof useChartSearch>[] = [];
  function Probe() {
    seen.push(useChartSearch(canvas, 'kale', []));
    return null;
  }
  const settle = () => React.act(async () => { await new Promise((done) => setTimeout(done, 250)); });
  await React.act(async () => root.render(React.createElement(Probe)));
  await settle();
  assert.equal(seen.at(-1)!.failed, true);
  await React.act(async () => seen.at(-1)!.retry());
  assert.equal(seen.at(-1)!.failed, false);
  await settle();
  assert.deepEqual([calls, seen.at(-1)!.charts], [2, []]);
});
