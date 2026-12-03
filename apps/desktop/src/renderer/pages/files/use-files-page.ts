import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { folderColors, type FileEntry } from '../../../contracts/files.ts';
import { useFormats } from '../../i18n/index.ts';
import { bindFileActions } from './files-actions.ts';
import type { FilesCommands } from './files-menu-entries.ts';
import { folderOf, folderPath, folderRowId, isFolderRow, nextSort, placeRows, sortRows, type Row, type Sort } from './files-model.ts';
import { pathLabel, usePersistedView, usePlace, useSelection } from './files-state.ts';
import { useFileAction, useFilesSnapshot, type FilesPorts } from './use-files.ts';
import type { MenuAnchor } from './FilesMenu.tsx';

function useRows(ports: FilesPorts) {
  const { locale } = useFormats();
  const { snapshot, error } = useFilesSnapshot(ports);
  const place = usePlace(snapshot);
  const [sort, setSort] = useState<Sort>({ key: 'name', direction: 1 });
  const [search, setSearch] = useState({ query: '', everywhere: false });
  const rows = useMemo(() => (snapshot ? sortRows(placeRows({ snapshot, place: place.place, ...search }), sort, locale) : []), [snapshot, place.place, search, sort, locale]);
  const order = useMemo(() => rows.map((row) => row.id), [rows]);
  const flat = 'all' in place.place || Boolean(search.query.trim() && search.everywhere);
  const where = useMemo(() => (flat && snapshot ? (row: (typeof rows)[number]) => pathLabel(snapshot.folders,
    row.type === 'folder' ? row.folder.parentId : row.entry.folderId) : undefined), [flat, snapshot]);
  return { snapshot, error, place, sort, setSort, search, setSearch, rows, order, where };
}

/** Selects and scrolls to `?item=` (from "Show in Files" or the assistant) once the snapshot has it. */
function useRouteItem(item: string | undefined, ready: boolean, select: (ids: string[]) => void) {
  useEffect(() => {
    if (!item || !ready) return;
    select([item]);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(item)}"]`)?.scrollIntoView({ block: 'center' }));
  }, [item, ready, select]);
}

function useOverlays() {
  const [renaming, setRenaming] = useState<string>();
  const [menu, setMenu] = useState<MenuAnchor & { ids: string[] }>();
  const [look, setLook] = useState<FileEntry>();
  const [moving, setMoving] = useState<string[]>();
  const closeMenu = useCallback(() => setMenu(undefined), []);
  return { renaming, setRenaming, menu, setMenu, closeMenu, look, setLook, moving, setMoving };
}

export function useFilesPage(ports: FilesPorts) {
  const t = useT();
  const data = useRows(ports);
  const selection = useSelection(data.order);
  const action = useFileAction();
  const actions = useMemo(() => bindFileActions({ ports, snapshot: data.snapshot, action, t }), [ports, data.snapshot, action, t]);
  const [view, setView] = usePersistedView();
  const overlays = useOverlays();
  const uploadInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useRouteItem(data.place.item, Boolean(data.snapshot), selection.set);
  const folder = 'all' in data.place.place ? null : data.place.place.folder;
  const trail = data.snapshot ? folderPath(data.snapshot.folders, folder) : [];
  return { ports, t, ...data, selection, action, actions, view, setView, overlays, uploadInput, searchInput, folder, trail };
}

export type FilesPageState = ReturnType<typeof useFilesPage>;

function entryOf(state: FilesPageState, id: string) {
  return state.snapshot?.items.find((entry) => entry.key === id);
}

function rowCommands(state: FilesPageState): Pick<FilesCommands, 'open' | 'look' | 'rename' | 'duplicate' | 'remove' | 'moveDialog'> {
  const { overlays, actions, selection } = state;
  return {
    open: (id) => {
      if (isFolderRow(id)) { state.place.go(folderOf(id)); return; }
      const entry = entryOf(state, id);
      if (entry) void actions.open(entry);
    },
    look: (id) => overlays.setLook(entryOf(state, id)),
    rename: (id) => {
      const folder = isFolderRow(id) && !state.order.includes(id) ? state.snapshot?.folders.find((entry) => entry.id === folderOf(id)) : undefined;
      if (folder) { state.place.go(folder.parentId); selection.set([id]); }
      overlays.setRenaming(id);
    },
    duplicate: (key) => void actions.duplicate(key),
    remove: (ids) => { selection.clear(); void actions.remove(ids); },
    moveDialog: (ids) => overlays.setMoving(ids),
  };
}

/** Everything the menus, toolbar and keyboard can do. */
export function filesCommands(state: FilesPageState): FilesCommands {
  const { overlays, actions, action, selection } = state;
  return {
    ...rowCommands(state),
    reveal: actions.reveal,
    color: (folder, color) => void action.run(async () => {
      await state.ports.files.request({ type: 'folder-color', id: folder, color: folderColors.find((option) => option === color) ?? null });
    }),
    newFolder: () => void action.run(async () => {
      const created = await actions.newFolder(state.folder);
      selection.set([folderRowId(created.id)]);
      overlays.setRenaming(folderRowId(created.id));
    }),
    upload: () => state.uploadInput.current?.click(),
    view: state.setView,
    sort: (key) => state.setSort((current) => nextSort(current, key)),
  };
}

/** Rows for menu ids; a folder picked in the tree may not be in the open folder's rows. */
export function menuRows(state: FilesPageState, ids: readonly string[]): Row[] {
  return ids.flatMap((id) => {
    const row = state.rows.find((candidate) => candidate.id === id);
    if (row) return [row];
    const folder = isFolderRow(id) ? state.snapshot?.folders.find((entry) => entry.id === folderOf(id)) : undefined;
    return folder ? [{ id, type: 'folder', folder, name: folder.name, kind: 'Folder', modified: folder.updated, count: 0 } satisfies Row] : [];
  });
}

export function openMenu(state: FilesPageState, event: MouseEvent, id?: string) {
  const ids = id && !state.selection.selected.has(id) ? [id] : id ? [...state.selection.selected] : [];
  state.overlays.setMenu({ x: event.clientX, y: event.clientY, ids });
}

export function commitRename(state: FilesPageState, id: string, name?: string) {
  state.overlays.setRenaming(undefined);
  const row = state.rows.find((candidate) => candidate.id === id);
  const value = name?.trim();
  if (!row || !value || value === row.name) return;
  void state.actions.rename(id, value);
}

/** OS files dropped on a folder row or tree entry go there; anywhere else they go into the open folder. */
export function dropTargetFolder(target: EventTarget, current: string | null) {
  const zone = (target as HTMLElement).closest?.<HTMLElement>('[data-drop-folder]')?.dataset.dropFolder;
  return zone === undefined ? current : zone === 'root' ? null : zone;
}
