import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, Fragment, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import type { useT } from '@jini-ai/ui';
import type { FolderTreePreferences } from '@difm/contracts';
import type { FileEntry, FilesView } from '@difm/contracts/files';
import { FoldersWorkspace } from '../react/files/FoldersWorkspace.js';
import type { ViewerEditors } from '../react/files/FilePreview.js';
import type { FilesUi } from '../react/files/ui.js';
import type { FilesPorts } from '../react/files/use-files.js';
import type { useFileTabs } from '../react/files/use-file-tabs.js';
import type { ViewerSession } from '../react/files/viewer-session.js';

const useFakeT = (() => (key: string) => 'injected:' + key) as unknown as typeof useT;
const useFakeTabs = (() => ({
  tabs: [], activeKey: undefined, show: async () => undefined, close: () => undefined, reorder: () => undefined,
})) as unknown as typeof useFileTabs;
const view = { sort: 'name', direction: 'asc', inspector: 'details', sheetHeight: 40, panel: 'hidden', openFiles: [] } as unknown as FilesView;
const id = '00000000-0000-4000-8000-000000000001';
const entry: FileEntry = {
  key: `library:${id}`, type: 'library', id, name: 'Notes.bin', kind: 'File', preview: 'none',
  folderId: null, href: '#/files', app: '#/library', can: { rename: false, duplicate: false, delete: false },
};

function fakePorts(): FilesPorts {
  const onChanged = () => () => undefined;
  return {
    files: { run: async ({ type }: { type: string }) => type === 'view' ? view : undefined, onChanged },
    library: { request: async () => undefined, onChanged },
    libraryActions: { run: async () => undefined },
    pdf: { list: async () => [], onChanged },
  } as unknown as FilesPorts;
}

const ui = {
  IconButton: ({ label, icon: _icon, ...props }: { label: string; icon: string }) => <button type="button" {...props}>{label}</button>,
  FileToolsSlot: ({ children }: { children?: ReactNode }) => <Fragment>{children}</Fragment>,
  FileTools: ({ children }: { children?: ReactNode }) => <Fragment>{children}</Fragment>,
  useFormats: () => ({ t: (text: string) => text, locale: 'en', number: (value: number) => String(value) }),
  pageContext: { entity: () => ({}), tab: () => ({}), folderTree: () => ({}) },
  selectAssistantObject: () => undefined,
  clearAssistantObject: () => undefined,
} as unknown as FilesUi;

const session = {
  viewing: true, file: { key: entry.key, entry }, folderId: null, lastKey: entry.key,
  setPdfView: () => undefined, setOfficeId: () => undefined,
} as unknown as ViewerSession;

const tree: FolderTreePreferences = { width: 20, setWidth: () => undefined };

test('the viewer body uses the translation hook injected through the folders workspace', async () => {
  const dom = new JSDOM('<main></main>');
  const container = dom.window.document.querySelector('main')!;
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <FoldersWorkspace useTHook={useFakeT} useFileTabsHook={useFakeTabs} ui={ui} ports={fakePorts()}
        session={session} editors={{} as ViewerEditors} tree={tree} />,
    ));
    const viewer = container.querySelector('.difm-file-viewer');
    assert.ok(viewer);
    for (const label of ['Details', 'Labels', 'Actions']) assert.match(viewer.textContent ?? '', new RegExp(`injected:${label}`, 'u'));
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const name of Object.keys(globals)) Reflect.deleteProperty(globalThis, name);
  }
});
