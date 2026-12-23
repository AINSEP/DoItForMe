import { createRoot } from 'react-dom/client';
import { mountSheetGrid } from '@difm/sheets/univer';
import Editor from '../../../../features/views-design/src/react/views/EmbeddedEditor.tsx';
import { EmbeddedWorkbook } from '../../../../features/views-design/src/react/views/EmbeddedSheet.tsx';
import type { EditorUi, MountWorkbookGrid, WorkbookGrid } from '../../../../features/views-design/src/react/views/editor-ports.ts';

let grid: WorkbookGrid | undefined;
let mounts = 0;
let changed: (() => void) | undefined;
let published: unknown;
let root: ReturnType<typeof createRoot> | undefined;
const downloads: { name: string; text: string }[] = [];
const nothing = () => {};
const invisible = () => null;
const mountGrid: MountWorkbookGrid = (input) => {
  grid = mountSheetGrid(input);
  mounts++;
  return grid;
};
const ui: EditorUi = {
  t: (text) => text,
  open: (id) => fixtureOpen(id),
  onChanged: (listener) => { changed = listener; return () => { changed = undefined; }; },
  onNotesChanged: () => undefined, reportSelection: nothing, selection: async () => {},
  readImageUrl: async () => { throw new Error('The fixture does not fetch images through the UI.'); },
  patch: async (input) => {
    if (typeof fixturePatch !== 'function') throw new Error('The fixture does not edit through the UI.');
    return fixturePatch(input);
  },
  exportFile: async () => { throw new Error('The fixture does not export through the UI.'); },
  download: (file) => { downloads.push({ name: file.name, text: new TextDecoder().decode(file.bytes) }); }, registerLiveDocument: () => nothing, focusDocument: nothing,
  selectObject: (object) => { if (object.kind === 'sheet') published = object; },
  clearObject: nothing, pageEntity: () => ({}), useImageSource: () => undefined, ask: nothing,
  Glyph: invisible, EditorGlyph: invisible, IconButton: invisible, NumericChart: invisible,
  FileTools: ({ children }) => <>{children}</>,
  FileDropHint: invisible, useFileDrop: () => ({ visible: false, label: '', over: false, busy: false, error: '', status: '' }),
  Workbook: (props) => <EmbeddedWorkbook {...props} mountGrid={mountGrid} />,
};

declare global {
  const fixtureOpen: EditorUi['open'];
  const fixturePatch: EditorUi['patch'] | undefined;
  interface Window {
    workbookFixture: {
      mount(id: string): void;
      unmount(): void;
      downloads(): { name: string; text: string }[];
      refresh(): void;
      mounts(): number;
      state(): { selection: ReturnType<WorkbookGrid['selection']>; published: unknown };
    };
  }
}

window.workbookFixture = {
  mount: (id) => {
    root = createRoot(document.getElementById('root')!);
    root.render(<Editor id={id} title="Budget" ui={ui} readOnly={false} />);
  },
  unmount: () => root?.unmount(),
  downloads: () => downloads,
  refresh: () => changed?.(),
  mounts: () => mounts,
  state: () => ({ selection: grid?.selection(), published }),
};
