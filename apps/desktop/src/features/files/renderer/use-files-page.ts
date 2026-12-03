import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { folderColors, type FilesView } from '../contracts/index.ts';
import { useFormats } from '../../../renderer/i18n/index.ts';
import { rememberFilesSelection } from './viewer-session.ts';
import { bindFileActions, split } from './files-actions.ts';
import type { FilesCommands } from './files-menu-entries.ts';
import { folderOf, folderPath, folderRowId, isFolderRow, nextSort, placeRows, sortRows, type Row, type Sort } from './files-model.ts';
import { pathLabel, usePlace, useSelection } from './files-state.ts';
import { errorText, useFileAction, useFilesSnapshot, type FilesPorts } from './use-files.ts';
import type { MenuAnchor } from './FilesMenu.tsx';

export function useFilesView(files: FilesPorts['files']) {
  const [preferences, setPreferences] = useState<FilesView>({ view: 'list', sort: 'name', direction: 'asc', inspector: 'details' });
  useEffect(() => {
    let live = true;
    const refresh = () => void files.request({ type: 'view' }).then((value) => { if (live) setPreferences(value); }, () => undefined);
    refresh();
    const stop = files.onChanged({ listener: refresh });
    return () => { live = false; stop(); };
  }, [files]);
  const update = async (input: Partial<FilesView>) => {
    const value = await files.request({ type: 'view', ...input });
    setPreferences(value);
  };
  return { preferences, update };
}

function useRows(ports: FilesPorts, report: (error: unknown) => void) {
  const { locale } = useFormats();
  const { snapshot, error } = useFilesSnapshot(ports);
  const place = usePlace(ports.files, snapshot, report);
  const { preferences, update } = useFilesView(ports.files);
  const sort: Sort = { key: preferences.sort, direction: preferences.direction === 'asc' ? 1 : -1 };
  const [search, setSearch] = useState({ query: '', everywhere: false });
  const rows = useMemo(() => (snapshot ? sortRows(placeRows({ snapshot, place: place.place, ...search }), sort, locale) : []), [snapshot, place.place, search, sort, locale]);
  const order = useMemo(() => rows.map((row) => row.id), [rows]);
  const flat = 'all' in place.place || Boolean(search.query.trim() && search.everywhere);
  const where = useMemo(() => (flat && snapshot ? (row: (typeof rows)[number]) => pathLabel(snapshot.folders,
    row.type === 'folder' ? row.folder.parentId : row.entry.folderId) : undefined), [flat, snapshot]);
  return { snapshot, error, place, sort, update, view: preferences.view, search, setSearch, rows, order, where };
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
  const [moving, setMoving] = useState<string[]>();
  const closeMenu = useCallback(() => setMenu(undefined), []);
  return { renaming, setRenaming, menu, setMenu, closeMenu, moving, setMoving };
}

export function useFilesPage(ports: FilesPorts) {
  const t = useT();
  const action = useFileAction();
  const data = useRows(ports, (error) => { void action.run(async () => { throw new Error(errorText(error)); }); });
  const selection = useSelection(data.order);
  useEffect(() => {
    const { folders, keys } = split(selection.selected);
    return rememberFilesSelection(keys, folders);
  }, [selection.selected]);
  const actions = useMemo(() => bindFileActions({ ports, snapshot: data.snapshot, action, t }), [ports, data.snapshot, action, t]);
  const overlays = useOverlays();
  const uploadInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useRouteItem(data.place.item, Boolean(data.snapshot), selection.set);
  const folder = 'all' in data.place.place ? null : data.place.place.folder;
  const trail = data.snapshot ? folderPath(data.snapshot.folders, folder) : [];
  return { ports, t, ...data, selection, action, actions, overlays, uploadInput, searchInput, folder, trail };
}

export type FilesPageState = ReturnType<typeof useFilesPage>;

function entryOf(state: FilesPageState, id: string) {
  return state.snapshot?.items.find((entry) => entry.key === id);
}

function rowCommands(state: FilesPageState): Pick<FilesCommands, 'open' | 'rename' | 'duplicate' | 'remove' | 'moveDialog'> {
  const { overlays, actions, selection } = state;
  return {
    open: (id) => {
      if (isFolderRow(id)) { state.place.go(folderOf(id)); return; }
      const entry = entryOf(state, id);
      if (entry) void actions.open(entry);
    },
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
      state.setSearch({ ...state.search, query: '' });
      selection.set([folderRowId(created.id)]);
      overlays.setRenaming(folderRowId(created.id));
    }),
    upload: () => state.uploadInput.current?.click(),
    view: (view) => void action.run(() => state.update({ view })),
    sort: (key) => {
      const next = nextSort(state.sort, key);
      void action.run(() => state.update({ sort: next.key, direction: next.direction === 1 ? 'asc' : 'desc' }));
    },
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
