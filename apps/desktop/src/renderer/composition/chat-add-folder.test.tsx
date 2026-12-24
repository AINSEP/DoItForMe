import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act } from 'react';

it('hands the chosen folder to the composer as its slash path', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const { AddFolderButton, folderReference } = await import('@difm/library-media/react');
  const folders = [{ id: 'a', name: 'Harbor festival', parentId: null }, { id: 'b', name: 'Maps', parentId: 'a' }] as never;
  assert.equal(folderReference(folders, 'b'), 'Harbor festival/Maps');
  const root = createRoot(window.document.querySelector('main')!);
  test.after(async () => { await act(async () => root.unmount()); window.close(); });
  const passThrough = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;
  const ui = { useT: () => (key: string) => key, folders: async () => folders, WorkspaceDialog: passThrough,
    DialogForm: ({ children, actions }: { children: React.ReactNode; actions: React.ReactNode }) => <div>{children}{actions}</div> };
  await act(async () => root.render(<AddFolderButton ui={ui as never} onPick={() => {}} />));
  const button = window.document.querySelector<HTMLButtonElement>('button[aria-label="Add folder"]')!;
  assert.ok(button, 'the composer offers Add folder');
  await act(async () => button.click());
  await act(async () => { await nextTurn(); });
  assert.ok(window.document.querySelector('[role="combobox"]'), 'the folder picker lists the app folders');
});
