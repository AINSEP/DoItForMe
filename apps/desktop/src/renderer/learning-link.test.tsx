import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';
import { useLearningView, type LearningCommands, type LearningView } from '@difm/learning/react';

it('opens the entry a link names, and selects nothing when it is gone', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { React, window, document: window.document, HTMLElement: window.HTMLElement, Element: window.Element, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(window.document.body);
  test.after(async () => {
    await act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const commands = { feed: async () => ({ events: [{ id: 'one' }], nextOffset: null, pendingCount: 1 }),
    settings: async () => ({}), onChanged: () => () => {} } as unknown as LearningCommands;
  let view: LearningView | undefined;
  function Page({ item }: { item: string }) {
    view = useLearningView({ commands, tab: 'needs-review', onTabChange: () => {}, item });
    return null;
  }
  await act(async () => root.render(<Page item="one" />));
  assert.equal(view?.selected?.id, 'one');
  await act(async () => root.render(<Page item="gone" />));
  assert.equal(view?.selected, undefined);
  assert.equal(view?.error, '');
});
