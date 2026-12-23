import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, type ComponentProps, type ReactNode } from 'react';
import * as React from 'react';
import { JSDOM } from 'jsdom';
import { LibraryPage } from '../react/LibraryPage.js';
import { FolderResults } from '../react/files/FilesPage.js';
import { itemRow } from '../react/files/files-model.js';

async function mount(context: { after: (cleanup: () => Promise<void>) => void }) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  context.after(async () => { await act(async () => root.unmount()); window.close(); });
  const click = (label: string) => act(async () => host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click());
  const name = () => host.querySelector<HTMLInputElement>('input[aria-label="Name"]')!;
  const type = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(name(), value);
    name().dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const save = () => act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Save"]')!.click());
  return { window, host, root, click, name, type, save };
}

const t = (message: string, values?: Record<string, string | number>) => message.replace('{name}', String(values?.['name'] ?? '{name}'));
const IconButton = ({ label, onClick }: { label: string; onClick?: (event: React.MouseEvent) => void }) =>
  <button type="button" aria-label={label} onClick={onClick} />;
const items = [['a', 'Notes.txt', 'text/plain'], ['b', 'Chime.wav', 'audio/wav']].map(([id, name, mime]) =>
  ({ id: id!, name: name!, mime: mime!, kind: mime === 'audio/wav' ? 'other' : 'document', tags: [], size: 4 }));

function libraryProps(rename: () => Promise<void>) {
  const Nothing = () => null;
  return {
    library: {}, actions: {}, usePageHash: () => '#/library', navigate: () => {}, pageEntity: () => ({}), pageLibraryFilters: () => ({}),
    useFileDrop: () => ({ over: false, handlers: {} }), FileDropHint: Nothing, PageHeading: Nothing, EmptyState: Nothing, TabBar: Nothing,
    TabPanel: ({ children }: { children: ReactNode }) => <>{children}</>,
    cards: { IconButton, Dialog: Nothing, actions: { rename, trash: async () => {} } },
    useI18nHook: () => ({ t, locale: 'en-US' }),
    useFiltersHook: () => ({ query: '', tag: '', offset: 0, result: { data: { items, more: false } }, change: () => {}, resetPage: () => {}, move: () => {} }),
    useLibraryActionHook: () => ({ busy: false, error: '', status: '', run: async () => {} }),
  } as unknown as ComponentProps<typeof LibraryPage>;
}

test('an audio file has an audio icon', async (context) => {
  const view = await mount(context);
  await act(async () => view.root.render(<LibraryPage {...libraryProps(async () => {})} />));
  const icons = [...view.host.querySelectorAll('.difm-library-file-icon i')].map((icon) => icon.className);
  assert.match(icons[0]!, /ri-file-text-line/u);
  assert.match(icons[1]!, /ri-music-2-line/u);
});

test('a typed Library name is kept while another item is renamed, and Cancel discards it', async (context) => {
  const view = await mount(context);
  await act(async () => view.root.render(<LibraryPage {...libraryProps(async () => {})} />));
  await view.click('Edit Notes.txt');
  await view.type('Half typed');
  await view.click('Edit Chime.wav');
  assert.equal(view.name().value, 'Chime');
  await view.click('Edit Notes.txt');
  assert.equal(view.name().value, 'Half typed');
  await view.click('Cancel');
  await view.click('Edit Notes.txt');
  assert.equal(view.name().value, 'Notes');
});

test('a rename that loses the connection says so in plain words', async (context) => {
  const view = await mount(context);
  await act(async () => view.root.render(<LibraryPage {...libraryProps(async () => { throw new TypeError('Failed to fetch'); })} />));
  await view.click('Edit Chime.wav');
  await view.type('Bell');
  await view.save();
  assert.equal(view.host.querySelector('[role="alert"]')?.textContent, 'Could not connect. Check your connection and try again.');
  await view.click('Cancel');
});

test('a typed folder name is kept while another item is opened', async (context) => {
  const view = await mount(context);
  Object.defineProperty(view.window.HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 34 });
  const rows = [itemRow({ key: 'library:f', type: 'library', id: 'f', name: 'File.txt', kind: 'Text', preview: 'text', folderId: 'folder',
    href: '#', app: '#', can: { rename: true, duplicate: false, delete: false } })];
  const ui = { useFormats: () => ({ t, locale: 'en-US', number: String }), IconButton, Dialog: () => null };
  const state = { filtering: { rows, globalSearch: false, searching: false, loading: false },
    view: { preferences: { sort: 'name', direction: 'asc' } }, files: { run: async () => ({}) } };
  const props = { ui, state, title: 'Folder', inside: true, useTHook: () => t } as unknown as ComponentProps<typeof FolderResults>;
  await act(async () => view.root.render(<FolderResults {...props} />));
  await view.click('Edit File.txt');
  await view.type('Kept across pages');
  // Opening another folder or item unmounts the whole page.
  await act(async () => view.root.render(<></>));
  await act(async () => view.root.render(<FolderResults {...props} />));
  await view.click('Edit File.txt');
  assert.equal(view.name().value, 'Kept across pages');
  await view.click('Cancel');
});
