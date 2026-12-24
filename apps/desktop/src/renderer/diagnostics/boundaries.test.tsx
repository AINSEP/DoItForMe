import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';
import type { RenderCrash } from '../../contracts/diagnostics.ts';
import { PageErrorBoundary } from './boundaries.tsx';

async function crash(t: TestContext, error: unknown) {
  const { window } = new JSDOM('<main></main>');
  Object.assign(globalThis, { React, window, document: window.document, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const sent: RenderCrash[] = [];
  const port = { track: async (info: RenderCrash) => { sent.push(info); }, reload: async () => {} };
  function Broken(): React.ReactNode { throw error; }
  const root = createRoot(window.document.querySelector('main')!, { onCaughtError: () => {} });
  t.after(async () => { await act(async () => root.unmount()); window.close(); });
  await act(async () => root.render(<PageErrorBoundary screen="tasks" port={port}><Broken /></PageErrorBoundary>));
  assert.equal(sent.length, 1);
  return sent[0]!;
}

test('a crashed screen reports only the class of its error, never its text', async (t) => {
  const text = 'private words https://private.example';
  for (const [error, cause] of [
    [new TypeError(text), 'TypeError'], [new RangeError(text), 'RangeError'],
    [new ReferenceError(text), 'ReferenceError'], [new SyntaxError(text), 'SyntaxError'],
    [new TypeError('Failed to fetch dynamically imported module: https://private.example/a.js'), 'ScreenFileNotLoaded'],
    [new Error('Unable to preload CSS for /assets/a.css'), 'ScreenFileNotLoaded'],
    [new Error(text), 'other'], [text, 'other'],
  ] as const) {
    const { id, ...sent } = await crash(t, error);
    assert.match(id, /^ERR-/u);
    assert.deepEqual(sent, { screen: 'tasks', code: 'RENDER_CRASH', cause });
  }
});
