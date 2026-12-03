import type { FileEntry, FileFolder, FilesSnapshot } from '../../../contracts/files.ts';

export type SortKey = 'name' | 'kind' | 'size' | 'modified';
export type Sort = { key: SortKey; direction: 1 | -1 };
export type FilesView = 'list' | 'grid' | 'columns';
/** A folder (null is the top level) or the flat "All files" list. */
export type Place = { folder: string | null } | { all: true };
export type Row =
  | { id: string; type: 'folder'; folder: FileFolder; name: string; kind: 'Folder'; modified: number; count: number }
  | { id: string; type: 'item'; entry: FileEntry; name: string; kind: string; size?: number; modified?: number };

export const folderRowId = (id: string) => `folder:${id}`;
export const isFolderRow = (id: string) => id.startsWith('folder:');
export const folderOf = (rowId: string) => rowId.slice(7);
export const dropId = (folder: string | null) => `drop:${folder ?? 'root'}`;
export const dropTarget = (id: string) => (id === 'drop:root' ? null : id.slice(5));

export function folderPath(folders: readonly FileFolder[], id: string | null) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const trail: FileFolder[] = [];
  for (let current = id ? byId.get(id) : undefined; current && trail.length < 64; current = current.parentId ? byId.get(current.parentId) : undefined) {
    trail.unshift(current);
  }
  return trail;
}

function folderRows(snapshot: FilesSnapshot, folders: readonly FileFolder[]): Row[] {
  return folders.map((folder) => ({
    id: folderRowId(folder.id), type: 'folder', folder, name: folder.name, kind: 'Folder', modified: folder.updated,
    count: snapshot.items.filter((entry) => entry.folderId === folder.id).length + snapshot.folders.filter((child) => child.parentId === folder.id).length,
  }));
}

const itemRow = (entry: FileEntry): Row => ({ id: entry.key, type: 'item', entry, name: entry.name, kind: entry.kind, size: entry.size, modified: entry.modified });

/** Rows for a place, filtered by a search that covers this folder or everywhere. */
export function placeRows({ snapshot, place, query, everywhere }: { snapshot: FilesSnapshot; place: Place; query: string; everywhere: boolean }) {
  const text = query.trim().toLowerCase();
  const matches = (name: string) => !text || name.toLowerCase().includes(text);
  if ('all' in place || (text && everywhere)) {
    const folders = text ? snapshot.folders.filter((folder) => matches(folder.name)) : [];
    return [...folderRows(snapshot, folders), ...snapshot.items.filter((entry) => matches(entry.name)).map(itemRow)];
  }
  const folders = snapshot.folders.filter((folder) => folder.parentId === place.folder && matches(folder.name));
  const items = snapshot.items.filter((entry) => entry.folderId === place.folder && matches(entry.name));
  return [...folderRows(snapshot, folders), ...items.map(itemRow)];
}

const sizeOf = (row: Row) => (row.type === 'item' ? row.size ?? -1 : -1);

function compare(a: Row, b: Row, key: SortKey, locale: string) {
  if (key === 'size') return sizeOf(a) - sizeOf(b);
  if (key === 'modified') return (a.modified ?? 0) - (b.modified ?? 0);
  const left = key === 'kind' ? a.kind : a.name;
  const right = key === 'kind' ? b.kind : b.name;
  return left.localeCompare(right, locale, { numeric: true, sensitivity: 'base' });
}

/** Folders stay above items, as in Finder. */
export function sortRows(rows: readonly Row[], sort: Sort, locale: string) {
  return [...rows].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return sort.direction * compare(a, b, sort.key, locale) || a.name.localeCompare(b.name, locale);
  });
}

export function nextSort(current: Sort, key: SortKey): Sort {
  return current.key === key ? { key, direction: current.direction === 1 ? -1 : 1 } : { key, direction: key === 'modified' ? -1 : 1 };
}

/** Click, Cmd/Ctrl-click and Shift-click selection over the visible order. */
export function selectRow({ selected, anchor, order, id, toggle, range }: {
  selected: ReadonlySet<string>; anchor?: string; order: readonly string[]; id: string; toggle: boolean; range: boolean;
}) {
  if (range && anchor && order.includes(anchor)) {
    const [from, to] = [order.indexOf(anchor), order.indexOf(id)].sort((a, b) => a - b);
    return { selected: new Set(order.slice(from, (to ?? 0) + 1)), anchor };
  }
  if (toggle) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    return { selected: next, anchor: id };
  }
  return { selected: new Set([id]), anchor: id };
}

/** Folders a folder may move into: not itself and not its own descendants. */
export function movableTargets(folders: readonly FileFolder[], moving: ReadonlySet<string>) {
  const blocked = (folder: FileFolder): boolean => {
    for (let current: FileFolder | undefined = folder; current; current = folders.find((item) => item.id === current?.parentId)) {
      if (moving.has(current.id)) return true;
    }
    return false;
  };
  return folders.filter((folder) => !blocked(folder));
}

export function uniqueName(folders: readonly FileFolder[], parentId: string | null, base: string) {
  const taken = new Set(folders.filter((folder) => folder.parentId === parentId).map((folder) => folder.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let index = 2; ; index++) if (!taken.has(`${base} ${index}`.toLowerCase())) return `${base} ${index}`;
}

const kindIcons: Record<string, string> = {
  Folder: 'folder-3-fill', PDF: 'file-pdf-line', Image: 'image-line', Video: 'film-line', Audio: 'music-2-line', Text: 'file-text-line',
  Document: 'file-word-line', Spreadsheet: 'file-excel-line', Presentation: 'slideshow-line', 'Design board': 'artboard-line', Page: 'pages-line',
};
export const kindIcon = (kind: string) => kindIcons[kind] ?? 'file-line';
