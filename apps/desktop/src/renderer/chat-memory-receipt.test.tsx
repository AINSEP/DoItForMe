import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';

const event = (id: string, kind: 'memory' | 'skill', status: 'pending' | 'applied') => ({ id, kind, action: 'added', targetKey: 'learned:' + id,
  status, riskReasons: [], canUndo: status === 'applied' });

it('says nothing in chat about what waits for review, and keeps Saved with Undo', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const events = [event('a', 'memory', 'pending'), event('b', 'skill', 'pending'), event('c', 'memory', 'applied')];
  Object.assign(window, { difm: { memory: { onChanged: () => () => {} }, commands: { invoke: async () => ({ events, pendingCount: 2 }) } } });
  const globals = { React, window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { ChatMemoryReceipt } = await import('./composition/chat-memory-receipt.tsx');
  const root = createRoot(window.document.body);
  test.after(async () => {
    await act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  await act(async () => root.render(<ChatMemoryReceipt messages={[{ id: 'm', role: 'assistant', content: '', runId: 'r' }]} />));
  assert.equal(window.document.body.textContent, 'Saved · Undo');
});
