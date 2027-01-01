import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import type { SessionHistory } from '../react/chat-actions.js';

const chat = { id: 'first', title: 'First', messageCount: 0 };

async function mount(t: TestContext, list: () => Promise<(typeof chat)[]>, fails?: 'getItem' | 'setItem') {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const globals = { window, document: window.document, sessionStorage: window.sessionStorage, localStorage: window.localStorage,
    HTMLElement: window.HTMLElement, Element: window.Element, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  if (fails) t.mock.method(window.Storage.prototype, fails, () => { throw new Error('disabled'); });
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

test('a failed first load can be tried again, one load at a time', async (t) => {
  let reads = 0;
  let answer!: (chats: (typeof chat)[]) => void;
  const view = await mount(t, async () => {
    reads += 1;
    if (reads === 1) throw new Error('offline');
    return new Promise((resolve) => { answer = resolve; });
  });
  assert.equal(view.session().error, 'Could not load your chats.');
  await act(async () => view.session().retry!());
  assert.equal(view.session().retry, undefined, 'no second load while one runs');
  assert.equal(view.session().loading, true);
  await act(async () => answer([chat]));
  assert.equal(reads, 2);
  assert.deepEqual(view.session().chats, [chat]);
  assert.equal(view.session().error, null);
});

test('a failed refresh can be tried again, and another action’s error cannot', async (t) => {
  let fails = false;
  const view = await mount(t, async () => { if (fails) throw new Error('offline'); return [chat]; });
  fails = true;
  await view.change();
  fails = false;
  await act(async () => view.session().retry!());
  assert.equal(view.session().error, null);
  await act(() => view.session().rename({ id: 'first', title: 'New name' }));
  assert.equal(view.session().retry, undefined);
});

test('a late list failure cannot displace a newer successful refresh', async t => {
  const old = Promise.withResolvers<(typeof chat)[]>();
  let reads = 0;
  const view = await mount(t, async () => ++reads === 2 ? old.promise : [chat]);
  await view.change();
  await view.change();
  await act(async () => old.reject(new Error('old request')));
  assert.equal(view.session().error, null);
});

test('list refresh preserves a transcript refresh and a pending sample', async t => {
  const view = await mount(t, async () => [chat]);
  await act(async () => view.session().select({ id: chat.id, refresh: true }));
  await act(async () => view.session().createSample('Example'));
  await view.change();
  assert.deepEqual([view.session().transcriptRevision, view.session().sample], [1, { id: chat.id, prompt: 'Example' }]);
});

for (const method of ['getItem', 'setItem'] as const) {
  test('chat remains usable when preference storage fails at ' + method, async t => {
    const view = await mount(t, async () => [chat], method);
    assert.equal(view.session().error, null);
    assert.equal(view.session().active?.id, chat.id);
  });
}
