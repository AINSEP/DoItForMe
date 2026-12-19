import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useT } from '@jini-ai/ui';
import type { FolderTreePreferences } from '@difm/contracts';
import type { FileEntry, FilesView } from '@difm/contracts/files';
import { FoldersWorkspace } from '../react/files/FoldersWorkspace.js';
import type { ViewerEditors } from '../react/files/FilePreview.js';
import type { FilesUi } from '../react/files/ui.js';
import type { FilesPorts } from '../react/files/use-files.js';
import type { ViewerSession } from '../react/files/viewer-session.js';

const tag = 'injected:';
const useFakeT = (() => (key: string) => tag + key) as unknown as typeof useT;
const view: FilesView = { sort: 'name', direction: 'asc', inspector: 'details', sheetHeight: 40, panel: 'hidden' };
const key = 'library:00000000-0000-4000-8000-000000000001';
const entry: FileEntry = {
  key, type: 'library', id: '00000000-0000-4000-8000-000000000001', name: 'Notes.txt', kind: 'Text', preview: 'none',
  folderId: null, href: '#/files', app: '#/library', can: { rename: false, duplicate: false, delete: false },
};

function ports(): FilesPorts {
  const stop = () => undefined;
  return {
    files: {
      run: async ({ type }: { type: string }) => type === 'view' ? view : undefined,
      upload: async () => ({}), onChanged: () => stop,
    } as unknown as FilesPorts['files'],
    library: { request: async () => undefined, onChanged: () => stop } as unknown as FilesPorts['library'],
    libraryActions: { run: async () => undefined, upload: async () => ({}) } as unknown as FilesPorts['libraryActions'],
    pdf: { list: async () => [], onChanged: () => stop, view: async () => undefined } as unknown as FilesPorts['pdf'],
  };
}

const IconButton: FilesUi['IconButton'] = ({ label, icon, ...props }) =>
  <button type="button" aria-label={label} data-icon={icon} {...props}>{label}</button>;

const ui = {
  IconButton,
  invoke: async () => undefined,
  useFormats: () => ({ t: (text: string) => text, locale: 'en', number: (value: number) => String(value) }),
  pageContext: { entity: () => ({}), tab: () => ({}), folderTree: () => ({}) },
  selectAssistantObject: () => undefined,
  clearAssistantObject: () => undefined,
  copyReference: async () => '',
} as unknown as FilesUi;

const session = {
  viewing: true, file: { key, entry }, folderId: null, lastKey: key,
  setPdfView: () => undefined, setOfficeId: () => undefined,
} as unknown as ViewerSession;

const tree: FolderTreePreferences = { width: 20, setWidth: () => undefined };
const editors = {} as ViewerEditors;

test('the viewer body uses the translation hook injected through the folders workspace', async () => {
  const dom = new JSDOM('<main></main>');
  const container = dom.window.document.querySelector('main')!;
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <FoldersWorkspace useTHook={useFakeT} ui={ui} ports={ports()} session={session} editors={editors} tree={tree} />,
    ));
    const viewer = container.querySelector('.difm-file-viewer');
    assert.ok(viewer);
    assert.match(viewer.textContent ?? '', /injected:Details/u);
    assert.match(viewer.textContent ?? '', /injected:Labels/u);
    assert.match(viewer.textContent ?? '', /injected:Actions/u);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const name of Object.keys(globals)) Reflect.deleteProperty(globalThis, name);
  }
});
