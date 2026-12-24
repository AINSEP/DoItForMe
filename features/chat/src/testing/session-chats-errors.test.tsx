import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import type { SessionHistory } from '../react/chat-actions.js';

const chat = { id: 'first', title: 'First', messageCount: 0 };

async function mount(t: TestContext, list: () => Promise<(typeof chat)[]>) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { window, document: window.document, sessionStorage: window.sessionStorage, localStorage: window.localStorage,
    HTMLElement: window.HTMLElement, Element: window.Element, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  t.mock.method(console, 'warn', () => undefined);
  const { createRoot } = await import('react-dom/client');
  const { useSessionChats } = await import('../react/use-session-chats.js');
  let changed = () => {};
  const history = { list, load: async () => [], start: async () => chat,
    changeTitle: async () => { throw new Error('read only'); },
    onChanged: ({ listener }: { listener: () => void }) => { changed = listener; return () => {}; },
  } as unknown as SessionHistory;
  let session!: ReturnType<typeof useSessionChats>;
  function Probe() { session = useSessionChats({ history }); return null; }
  const root = createRoot(window.document.querySelector('main')!);
  t.after(async () => {
    await act(async () => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  await act(async () => root.render(<Probe />));
  return { session: () => session, change: () => act(async () => { changed(); }) };
}

test('a refresh that works clears the failed refresh notice', async (t) => {
  let fails = false;
  const view = await mount(t, async () => { if (fails) throw new Error('offline'); return [chat]; });
  fails = true;
  await view.change();
  assert.equal(view.session().error, 'Could not refresh your chats.');
  fails = false;
  await view.change();
  assert.equal(view.session().error, null);
});

test('a refresh that works keeps the error of another action', async (t) => {
  const view = await mount(t, async () => [chat]);
  await act(() => view.session().rename({ id: 'first', title: 'New name' }));
  assert.equal(view.session().error, 'Could not rename the conversation.');
  await view.change();
  assert.equal(view.session().error, 'Could not rename the conversation.');
});
