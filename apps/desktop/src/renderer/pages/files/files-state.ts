import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FileFolder, FilesSnapshot } from '../../../contracts/files.ts';
import { filesHash } from '../../../contracts/files.ts';
import { usePageHash } from '../notes/shared.ts';
import { folderPath, selectRow, type Place } from './files-model.ts';
import { filesRoute } from './routes.ts';

export type ListView = 'list' | 'grid';
const viewKey = 'difm.files.view';

export function usePersistedView() {
  const [view, setView] = useState<ListView>(() => (localStorage.getItem(viewKey) === 'grid' ? 'grid' : 'list'));
  useEffect(() => { localStorage.setItem(viewKey, view); }, [view]);
  return [view, setView] as const;
}

/** The current folder comes from the hash so Back works; "All files" is a local mode on top of it. */
export function usePlace(snapshot?: FilesSnapshot) {
  const hash = usePageHash();
  const route = filesRoute(hash);
  const [all, setAll] = useState(false);
  useEffect(() => { setAll(false); }, [hash]);
  const requested = route?.folder ?? null;
  const folder = requested && snapshot && !snapshot.folders.some((entry) => entry.id === requested) ? null : requested;
  const place: Place = all ? { all: true } : { folder };
  const go = useCallback((next: string | null) => {
    setAll(false);
    location.hash = filesHash({ folder: next });
  }, []);
  return { place, folder, all, item: route?.item, go, showAll: () => setAll(true) };
}

export type Selection = ReturnType<typeof useSelection>;

/** Selected row ids; ids that are not visible are ignored but kept, so a new row can arrive already selected. */
export function useSelection(order: readonly string[]) {
  const [state, setState] = useState<{ selected: ReadonlySet<string>; anchor?: string; focus?: string }>({ selected: new Set() });
  const selected = useMemo(() => new Set([...state.selected].filter((id) => order.includes(id))), [state.selected, order]);
  const click = useCallback((id: string, { toggle = false, range = false } = {}) => {
    setState((current) => ({ ...selectRow({ selected: current.selected, anchor: current.anchor, order, id, toggle, range }), focus: id }));
  }, [order]);
  const set = useCallback((ids: readonly string[], focus?: string) => {
    setState({ selected: new Set(ids), anchor: focus ?? ids.at(-1), focus: focus ?? ids.at(-1) });
  }, []);
  /** Shift+arrow: grow or shrink the range from the anchor to a new focus. */
  const extend = useCallback((id: string) => {
    setState((current) => ({ ...selectRow({ selected: current.selected, anchor: current.anchor ?? id, order, id, toggle: false, range: true }), focus: id }));
  }, [order]);
  const focus = state.focus && order.includes(state.focus) ? state.focus : undefined;
  return { selected, focus, click, set, extend, clear: () => setState((current) => ({ selected: new Set(), focus: current.focus })) };
}

/** "Work / Receipts" for a folder id; the top level is "". */
export function pathLabel(folders: readonly FileFolder[], id: string | null) {
  return folderPath(folders, id).map((folder) => folder.name).join(' / ');
}
