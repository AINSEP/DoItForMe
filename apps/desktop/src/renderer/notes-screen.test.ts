import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import * as React from 'react';
import { openEditorDom } from './editor-test-dom.ts';

const id = '3f0c9a4e-2b1d-4c8e-9a57-6d2f4b1e8c90';
type Note = { id: string; title: string; body: string; tags: string[]; links: []; revision: number; updatedAt: number };

/** The app's own Notes page composition over a made-up bridge. */
async function openNotes(test: TestContext, { hash = '#/notes', fail = false, truncated = false, notes = [] as Note[] } = {}) {
  const { window, document, root } = await openEditorDom(test);
  const calls: { id: string; input: Record<string, unknown> }[] = [];
  const listeners = new Set<() => void>();
  const state = { fail, note: notes[0] ?? { id, title: 'Plan', body: 'Made-up body', tags: ['old'], links: [] as [], revision: 1, updatedAt: 1 } };
  const bridge = {
    notes: {
      search: async ({ query }: { query: string }) => ({ notes: query ? [] : notes, truncated }),
      get: async () => state.note, links: async () => [], backlinks: async () => [], listLibrary: async () => [],
      onChanged: ({ listener }: { listener: () => void }) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    },
    commands: { invoke: async (call: { id: string; input: Record<string, unknown> }) => {
      calls.push(call);
      if (state.fail) throw new Error('Made-up failure');
      return { ...state.note, ...call.input, id, revision: Number(call.input['revision'] ?? 0) + 1 };
    } },
  };
  window.location.hash = hash;
  const close = test.mock.fn();
  Object.assign(window, { difm: bridge, close });
  Object.assign(globalThis, { location: window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'location'); });
  const { NotesPage } = await import('./composition/notes-office.tsx');
  const { LostNoteSaves } = await import('./composition/notes-lost-saves.tsx');
  const settle = () => React.act(async () => { await new Promise((done) => setTimeout(done, 40)); });
  await React.act(async () => root.render(React.createElement(React.Suspense, { fallback: null },
    React.createElement(NotesPage, { bridge: bridge.notes as never }), React.createElement(LostNoteSaves))));
  await settle(); await settle();
  const type = async (selector: string, value: string) => {
    const input = document.querySelector<HTMLInputElement>(selector)!;
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  };
  const go = async (next: string) => { await React.act(async () => { window.location.hash = next; window.dispatchEvent(new window.HashChangeEvent('hashchange')); }); await settle(); };
  const unload = async () => {
    const event = new window.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  const changed = async (next: Partial<Note>) => {
    state.note = { ...state.note, ...next };
    await React.act(async () => { for (const listener of listeners) listener(); });
    await settle();
  };
  const text = () => document.body.textContent ?? '';
  return { window, document, calls, state, close, type, go, unload, changed, settle, text };
}

const title = '.jini-office-note-fields input';

it('says when the list was cut, and keeps the hints on an empty list', async (test) => {
  const cut = await openNotes(test, { truncated: true, notes: [{ id, title: 'Plan', body: '', tags: [], links: [], revision: 1, updatedAt: 1 }] });
  assert.match(cut.text(), /Showing the first 50 matches\. Refine your search to see other notes\./u);
  await cut.type('input[type=search]', 'nothing');
  await cut.settle();
  assert.match(cut.text(), /No notes found.*Try a different search\./su);
});

it('suggests writing the first note when there are none', async (test) => {
  const empty = await openNotes(test);
  assert.match(empty.text(), /Choose New note to write your first one\./u);
});

it('writes nothing for a note that is opened and left', async (test) => {
  const screen = await openNotes(test, { hash: `#/notes/${id}` });
  await screen.go('#/notes');
  assert.deepEqual(screen.calls, []);
});

it('saves a changed note when it is left', async (test) => {
  const screen = await openNotes(test, { hash: `#/notes/${id}` });
  await screen.type(title, 'Changed plan');
  await screen.go('#/tasks');
  assert.deepEqual(screen.calls.map(({ id: command, input }) => [command, input['title'], input['revision']]), [['note.update', 'Changed plan', 1]]);
});

it('keeps the draft of a save that failed after leaving, says so anywhere, and reopens it on Notes', async (test) => {
  const screen = await openNotes(test, { hash: `#/notes/${id}`, fail: true });
  await screen.type(title, 'Unsaved plan');
  await screen.go('#/tasks');
  assert.match(screen.text(), /Unsaved plan: Your last note changes were not saved\./u);
  await screen.go('#/notes');
  const reopen = [...screen.document.querySelectorAll('button')].find((button) => button.textContent === 'Open unsaved draft');
  assert.ok(reopen);
  await React.act(async () => reopen.click());
  await screen.settle();
  assert.equal(screen.document.querySelector<HTMLInputElement>(title)?.value, 'Unsaved plan');
});

it('holds the window until a changed note is saved, then closes it', async (test) => {
  const screen = await openNotes(test, { hash: `#/notes/${id}` });
  assert.equal(await screen.unload(), false);
  await screen.type(title, 'Closing plan');
  assert.equal(await screen.unload(), true);
  assert.deepEqual(screen.calls.map(({ input }) => input['title']), ['Closing plan']);
  assert.equal(screen.close.mock.callCount(), 1);
  assert.equal(await screen.unload(), false);
});

it('keeps the window open when the save fails, and lets a second close through', async (test) => {
  const screen = await openNotes(test, { hash: `#/notes/${id}`, fail: true });
  await screen.type(title, 'Stuck plan');
  assert.equal(await screen.unload(), true);
  assert.equal(screen.close.mock.callCount(), 0);
  assert.equal(screen.document.querySelector<HTMLInputElement>(title)?.value, 'Stuck plan');
  assert.equal(await screen.unload(), false);
  screen.state.fail = false;
});

it('tells the desktop app a held note is saved, and leaves closing or reloading to it', async (test) => {
  const screen = await openNotes(test, { hash: `#/notes/${id}` });
  const settled = test.mock.fn();
  Object.assign((screen.window as unknown as { difm: object }).difm, { unload: { settled } });
  await screen.type(title, 'Reloaded plan');
  assert.equal(await screen.unload(), true);
  assert.deepEqual(settled.mock.calls.map((call) => call.arguments), [[{ saved: true }]]);
  assert.equal(screen.close.mock.callCount(), 0);
});

it('keeps the draft and says so when a newer version arrives', async (test) => {
  const screen = await openNotes(test, { hash: `#/notes/${id}` });
  await screen.type(title, 'My draft');
  await screen.changed({ title: 'Theirs', revision: 2 });
  assert.match(screen.text(), /This note changed while you were editing\. Your draft is still here\./u);
  assert.equal(screen.document.querySelector<HTMLInputElement>(title)?.value, 'My draft');
});

it('explains a tag that is too long and saves once for a double click', async (test) => {
  const screen = await openNotes(test, { hash: `#/notes/${id}` });
  // Each press renders before the next one, as in a browser, while the first save is still running.
  const save = async () => {
    const button = screen.document.querySelector<HTMLButtonElement>('button[type=submit]')!;
    React.act(() => { button.click(); });
    React.act(() => { button.click(); });
    await screen.settle();
  };
  await screen.type('.jini-office-note-fields label + label input', 'x'.repeat(49));
  await save();
  assert.deepEqual(screen.calls, []);
  assert.match(screen.text(), /Use up to 30 tags, each no longer than 48 characters\./u);
  await screen.type('.jini-office-note-fields label + label input', 'short');
  await save();
  assert.equal(screen.calls.length, 1);
});
