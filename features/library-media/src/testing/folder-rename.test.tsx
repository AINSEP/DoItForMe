import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, type ComponentProps } from 'react';
import * as React from 'react';
import { JSDOM } from 'jsdom';
import { FolderResults } from '../react/files/FilesPage.js';
import { itemRow } from '../react/files/files-model.js';

async function mount(context: { after: (cleanup: () => Promise<void>) => void }) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  // jsdom has no layout, so give the list a height for the virtual rows.
  Object.defineProperty(window.HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 340 });
  Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 600 });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  context.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  return { window, host, root };
}

test('a half-typed folder rename survives its row scrolling out of the list and back', async (context) => {
  const { window, host, root } = await mount(context);
  const rows = Array.from({ length: 200 }, (_, index) => itemRow({ key: `library:${index}`, type: 'library', id: String(index),
    name: `File ${index}.txt`, kind: 'Text', preview: 'text', folderId: 'folder', href: '#', app: '#',
    can: { rename: true, duplicate: false, delete: false } }));
  const t = (message: string) => message;
  const ui = {
    useFormats: () => ({ t, locale: 'en-US', number: String }),
    IconButton: ({ label, onClick }: { label: string; onClick?: (event: React.MouseEvent) => void }) =>
      <button type="button" aria-label={label} onClick={onClick} />,
    Dialog: () => null,
  };
  const state = {
    filtering: { rows, globalSearch: false, searching: false, loading: false },
    view: { preferences: { sort: 'name', direction: 'asc' } }, files: { run: async () => ({}) },
  };
  const props = { ui, state, title: 'Folder', inside: true, useTHook: () => t } as unknown as ComponentProps<typeof FolderResults>;
  await act(async () => root.render(<FolderResults {...props} />));
  const name = () => host.querySelector<HTMLInputElement>('input[aria-label="Name"]');
  const scrollTo = (top: number) => act(async () => {
    const list = host.querySelector<HTMLElement>('.difm-folders-scroll')!;
    Object.defineProperty(list, 'scrollTop', { configurable: true, writable: true, value: top });
    list.dispatchEvent(new window.Event('scroll'));
  });

  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Edit {name}"]')!.click());
  const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setValue.call(name(), 'Half typed');
    name()!.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await scrollTo(4000);
  assert.equal(name(), null, 'the edited row left the list');
  await scrollTo(0);

  assert.equal(name()?.value, 'Half typed');

  await act(async () => { name()!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(name(), null);
  // The row was rebuilt, so focus belongs on its new Edit button.
  const focused = window.document.activeElement!;
  assert.equal(focused.getAttribute('aria-label'), 'Edit {name}');
  assert.equal(focused.closest('[data-row-index]')?.getAttribute('data-row-index'), '0');
});
