import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';
import type { OfficeUi } from '@difm/notes-office/react';
import type { Note, NotesOperations } from '@difm/contracts';
import { useOpenOffice } from './composition/office-query.ts';
import { useNotesRead } from './shared/notes.ts';
import { BRIDGE_GLOBAL } from '../contracts/bridge.ts';

const id = '3f0c9a4e-2b1d-4c8e-9a57-6d2f4b1e8c90';

async function mount(test: { after: (cleanup: () => Promise<void>) => void }) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  test.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  return { window, host, root };
}

async function openPanel(test: Parameters<typeof mount>[0]) {
  const { window, host, root } = await mount(test);
  const state = { note: { id, title: 'Plan', body: 'first', tags: ['old'], links: [], revision: 1, updatedAt: 1 } as Note, saved: [] as { tags: string[] }[] };
  let held: Promise<void> | undefined;
  /** Makes the next saves wait, as a slow store does; the answer lets them finish. */
  const hold = () => {
    let finish!: () => void;
    held = new Promise<void>((done) => { finish = done; });
    return () => { held = undefined; finish(); };
  };
  const listeners = new Set<() => void>();
  const notes = {
    get: async () => state.note, links: async () => [], backlinks: async () => [],
    onChanged: ({ listener }: { listener: () => void }) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  } as unknown as NotesOperations;
  const item = { id, title: 'Plan', quickNote: true };
  const ui = {
    useT: () => (key: string) => key, useNotesRead,
    useOpenOffice: () => ({ item }),
    IconButton: ({ label, onClick }: { label: string; onClick?: () => void }) =>
      <button type="button" aria-label={label} onClick={onClick} />,
    mutateNote: async (input: { tags: string[] }) => {
      if (input.tags.some((tag) => tag.length > 48)) throw new Error('Use up to 30 tags, each no longer than 48 characters.');
      state.saved.push(input);
      await held;
      // The store answers with what it wrote, one revision on.
      return { ...state.note, tags: input.tags, revision: state.note.revision + 1 };
    },
    notesError: ({ error }: { error: Error }) => error.message, linkHref: () => '#',
  } as unknown as OfficeUi;
  // Imported after the DOM exists: the package also loads Jini's screens, and React picks its input events as it loads.
  const { loadOfficeFile } = await import('@difm/notes-office/react');
  const { default: OfficeFileEditor } = await loadOfficeFile();
  await act(async () => root.render(<OfficeFileEditor id={id} notes={notes} ui={ui} onOpen={() => {}}
    editor={({ extra }) => <>{extra}</>} />));
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Note links and tags"]')!.click());
  const tags = () => host.querySelector<HTMLInputElement>('form input')!;
  const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  const type = (value: string) => act(async () => {
    setValue.call(tags(), value);
    tags().dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const changed = async (next: Partial<Note>) => {
    state.note = { ...state.note, ...next };
    await act(async () => { for (const listener of listeners) listener(); });
  };
  const save = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  const press = (label: string) => act(async () => host.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!.click());
  return { host, state, tags, type, changed, save, press, hold };
}

it('keeps unsaved tags when the note body is saved, and saves them on the new revision', async (test) => {
  const { host, state, tags, type, changed, save } = await openPanel(test);
  await type('old, unsaved');
  await changed({ body: 'second', revision: 2 });
  assert.equal(tags().value, 'old, unsaved');
  // Two presses while the first save is still running write once.
  await act(async () => { save(); save(); });
  assert.deepEqual(state.saved, [{ operation: 'update', id, title: 'Plan', body: 'second', tags: ['old', 'unsaved'], links: [], revision: 2 }]);
  // A tag the store would refuse is explained here and not sent.
  await type('x'.repeat(49));
  await act(async () => save());
  assert.equal(state.saved.length, 1);
  assert.equal(host.querySelector('form [role="status"]')?.textContent, 'Use up to 30 tags, each no longer than 48 characters.');
});

it('saves a tag the assistant added while the person was typing theirs', async (test) => {
  const { state, tags, type, changed, save } = await openPanel(test);
  await type('old, mine');
  await changed({ tags: ['old', 'assistant'], revision: 2 });
  assert.equal(tags().value, 'old, mine');
  await act(async () => save());
  assert.deepEqual(state.saved.at(-1)?.tags, ['old', 'mine', 'assistant']);
});

it('leaves a tag deleted when the panel was closed on unsaved typing before it was added', async (test) => {
  const { state, tags, type, changed, save, press } = await openPanel(test);
  await type('old, never saved');
  await press('Close');
  await changed({ tags: ['old', 'later'], revision: 2 });
  await press('Note links and tags');
  assert.equal(tags().value, 'old, later');
  await type('old');
  await act(async () => save());
  assert.deepEqual(state.saved.at(-1)?.tags, ['old']);
});

it('keeps a tag the assistant adds while the person types again during a save', async (test) => {
  const { state, tags, type, changed, save, hold } = await openPanel(test);
  await type('old, first');
  const finish = hold();
  await act(async () => save());
  await type('old, first, second');
  await act(async () => finish());
  await changed({ tags: ['old', 'first', 'assistant'], revision: 3 });
  assert.equal(tags().value, 'old, first, second');
  await act(async () => save());
  assert.deepEqual(state.saved.at(-1)?.tags, ['old', 'first', 'second', 'assistant']);
});

it('takes the old note\'s form away while another note opens, so nothing typed there is thrown away', async (test) => {
  const { window, host, root } = await mount(test);
  const next = '8a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const noteFor = (noteId: string) => ({ id: noteId, title: 'Plan', body: '', tags: [noteId === id ? 'first' : 'second'], links: [], revision: 1, updatedAt: 1 }) as Note;
  let answer = () => {};
  Object.assign(window, { [BRIDGE_GLOBAL]: { commands: { invoke: async ({ input }: { input: { command: { id: string } } }) => {
    const noteId = input.command.id;
    if (noteId === next) await new Promise<void>((resolve) => { answer = resolve; });
    return { id: noteId, title: 'Plan', quickNote: true };
  } } } });
  const notes = { get: async ({ id: noteId }: { id: string }) => noteFor(noteId), links: async () => [], backlinks: async () => [],
    onChanged: () => () => {} } as unknown as NotesOperations;
  const ui = { useT: () => (key: string) => key, useNotesRead, useOpenOffice, linkHref: () => '#',
    IconButton: ({ label, onClick }: { label: string; onClick?: () => void }) => <button type="button" aria-label={label} onClick={onClick} />,
  } as unknown as OfficeUi;
  const { loadOfficeFile } = await import('@difm/notes-office/react');
  const { default: OfficeFileEditor } = await loadOfficeFile();
  const show = (noteId: string) => act(async () => root.render(<OfficeFileEditor id={noteId} notes={notes} ui={ui} onOpen={() => {}}
    editor={({ extra }) => <>{extra}</>} />));
  const openDetails = () => act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Note links and tags"]')!.click());
  const tags = () => host.querySelector<HTMLInputElement>('form input');
  await show(id);
  await openDetails();
  assert.equal(tags()?.value, 'first');
  await show(next);
  // Not compared with null: a failure would print the whole element, which runs out of memory.
  assert.ok(!tags(), 'the form of the note being left is still on screen');
  await act(async () => answer());
  await openDetails();
  assert.equal(tags()?.value, 'second');
});
