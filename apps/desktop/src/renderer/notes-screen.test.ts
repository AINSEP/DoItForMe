import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import * as React from 'react';
import { openEditorDom } from './editor-test-dom.ts';

const id = '3f0c9a4e-2b1d-4c8e-9a57-6d2f4b1e8c90';
type Note = { id: string; title: string; body: string; tags: string[]; links: []; revision: number; updatedAt: number };

/** Lost drafts outlive a page, so each test leaves none behind for the next. */
async function lostDrafts(test: TestContext) {
  const { readLostDrafts, dropLostDraft, keepLeftBody, onLeaveSave } = await import('./shared/note-saves.ts');
  test.after(() => { for (const draft of readLostDrafts()) dropLostDraft(draft.key); });
  /** A save from an editor that has already gone, which fails. */
  const loseDraft = async (body: string) => {
    await React.act(async () => {
      const saving = Promise.reject(new Error('Made-up failure'));
      keepLeftBody(saving, body);
      onLeaveSave(saving, { id, title: 'Gone note' });
      await new Promise((done) => setTimeout(done, 40));
    });
  };
  return { loseDraft };
}

function installHost(test: TestContext, window: object & { location: Location }, host: object) {
  Object.assign(window, host);
  Object.assign(globalThis, { location: window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'location'); });
}

/** The app's own note editor and lost-save notice over a made-up bridge; `editor: false` shows the notice alone. */
async function openNotes(test: TestContext, { fail = false, note, editor = true }: { fail?: boolean; note?: Note; editor?: boolean } = {}) {
  const { window, document, root } = await openEditorDom(test);
  const calls: { id: string; input: Record<string, unknown> }[] = [];
  const state = { closes: 0, fail, note: note ?? { id, title: 'Plan', body: 'Made-up body', tags: ['old'], links: [] as [], revision: 1, updatedAt: 1 } };
  const bridge = {
    notes: {
      search: async () => ({ notes: [], truncated: false }),
      get: async () => state.note, links: async () => [], backlinks: async () => [], listLibrary: async () => [],
      onChanged: () => () => {},
    },
    commands: { invoke: async (call: { id: string; input: Record<string, unknown> }) => {
      calls.push(call);
      if (state.fail) throw new Error('Made-up failure');
      return { ...state.note, ...call.input, id, revision: Number(call.input['revision'] ?? 0) + 1 };
    } },
  };
  const close = () => { state.closes += 1; };
  installHost(test, window, { difm: bridge, close });
  const { NoteEditor } = await import('./composition/notes-office.tsx');
  const { LostNoteSaves } = await import('./composition/notes-lost-saves.tsx');
  const { loseDraft } = await lostDrafts(test);
  const settle = () => React.act(async () => { await new Promise((done) => setTimeout(done, 40)); });
  const render = async (visible: boolean) => {
    await React.act(async () => root.render(React.createElement(React.Suspense, { fallback: null },
      visible && React.createElement(NoteEditor, {
        bridge: bridge.notes as never, note: state.note, onSaved: () => {}, onRemoved: () => {},
      }), React.createElement(LostNoteSaves))));
    await settle();
  };
  await render(editor);
  const type = async (selector: string, value: string) => {
    const input = document.querySelector<HTMLInputElement>(selector)!;
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  };
  const unload = async () => {
    const event = new window.Event('beforeunload', { cancelable: true });
    await React.act(async () => { window.dispatchEvent(event); });
    await settle();
    return event.defaultPrevented;
  };
  const changed = async (next: Partial<Note>) => {
    state.note = { ...state.note, ...next };
    await render(true);
  };
  const text = () => document.body.textContent ?? '';
  return { window, document, calls, state, loseDraft, type, leave: () => render(false), unload, changed, settle, text };
}

const title = '.jini-office-note-fields input';

it('writes nothing for a note that is opened and left', async (test) => {
  const screen = await openNotes(test);
  await screen.leave();
  assert.deepEqual(screen.calls, []);
});

it('saves a changed note when it is left', async (test) => {
  const screen = await openNotes(test);
  await screen.type(title, 'Changed plan');
  await screen.leave();
  assert.deepEqual(screen.calls.map(({ id: command, input }) => [command, input['title'], input['revision']]), [['note.update', 'Changed plan', 1]]);
});

it('keeps a note\'s tags and links when it is edited in the editor and saved', async (test) => {
  const links = [{ kind: 'task', id }] as unknown as [];
  const note = { id, title: 'Plan', body: 'Made-up body', tags: ['garden', 'spring'], links, revision: 1, updatedAt: 1 };
  const screen = await openNotes(test, { note });
  await screen.type(title, 'Changed plan');
  await screen.leave();
  assert.deepEqual(screen.calls.map(({ input }) => [input['title'], input['tags'], input['links']]),
    [['Changed plan', ['garden', 'spring'], links]]);
});

it('offers the draft text after a save fails on leaving the editor', async (test) => {
  const screen = await openNotes(test, { fail: true });
  await screen.type(title, 'Unsaved plan');
  await screen.leave();
  assert.match(screen.text(), /Unsaved plan: Your last note changes were not saved\./u);
  assert.match(screen.text(), /Copy draft text/u);
  const { readLostDrafts } = await import('./shared/note-saves.ts');
  assert.deepEqual(readLostDrafts().map(({ title, body }) => [title, body]), [['Unsaved plan', 'Made-up body']]);
});

it('holds the window until a changed note is saved, then closes it', async (test) => {
  const screen = await openNotes(test);
  assert.equal(await screen.unload(), false);
  await screen.type(title, 'Closing plan');
  assert.equal(await screen.unload(), true);
  assert.deepEqual(screen.calls.map(({ input }) => input['title']), ['Closing plan']);
  assert.equal(screen.state.closes, 1);
  assert.equal(await screen.unload(), false);
});

it('keeps the window open when the save fails, and lets a second close through', async (test) => {
  const screen = await openNotes(test, { fail: true });
  await screen.type(title, 'Stuck plan');
  assert.equal(await screen.unload(), true);
  assert.equal(screen.state.closes, 0);
  assert.equal(screen.document.querySelector<HTMLInputElement>(title)?.value, 'Stuck plan');
  assert.equal(await screen.unload(), false);
  screen.state.fail = false;
});

it('tells the desktop app a held note is saved, and leaves closing or reloading to it', async (test) => {
  const screen = await openNotes(test);
  const settled = test.mock.fn();
  Object.assign((screen.window as unknown as { difm: object }).difm, { unload: { settled } });
  await screen.type(title, 'Reloaded plan');
  assert.equal(await screen.unload(), true);
  assert.deepEqual(settled.mock.calls.map((call) => call.arguments), [[{ saved: true }]]);
  assert.equal(screen.state.closes, 0);
});

it('holds the first close while a lost draft is listed, and lets the next one through', async (test) => {
  const screen = await openNotes(test);
  await screen.loseDraft('Lost text');
  assert.equal(await screen.unload(), true);
  assert.equal(screen.state.closes, 0);
  assert.equal(await screen.unload(), false);
  await screen.loseDraft('Another lost text');
  assert.equal(await screen.unload(), true);
});

it('shows the text of a lost draft when it cannot be copied', async (test) => {
  const screen = await openNotes(test, { editor: false });
  Object.defineProperty(screen.window.navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
  const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: screen.window.navigator });
  test.after(() => { Object.defineProperty(globalThis, 'navigator', real); });
  await screen.loseDraft('Only copy of this');
  const copy = [...screen.document.querySelectorAll('button')].find((button) => button.textContent === 'Copy draft text')!;
  await React.act(async () => copy.click());
  await screen.settle();
  assert.match(screen.text(), /Could not copy the text\./u);
  assert.equal(screen.document.querySelector('textarea')?.value, 'Only copy of this');
});

it('keeps the original draft and revision when a newer version arrives', async (test) => {
  const screen = await openNotes(test);
  await screen.type(title, 'My draft');
  await screen.changed({ title: 'Theirs', revision: 2 });
  assert.equal(screen.document.querySelector<HTMLInputElement>(title)?.value, 'My draft');
  await screen.leave();
  assert.deepEqual(screen.calls.map(({ input }) => [input['title'], input['revision']]), [['My draft', 1]]);
});

it('explains a tag that is too long and saves once for a double click', async (test) => {
  const screen = await openNotes(test);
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
  assert.deepEqual(screen.calls.map(({ input }) => input['tags']), [['short']]);
});
