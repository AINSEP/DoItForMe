import type { FileEntry, FileFolder, FilesSnapshot, FilesView } from '@difm/contracts/files';

export type Row =
  | { id: string; type: 'folder'; folder: FileFolder; name: string; tags?: string[]; modified: number }
  | { id: string; type: 'item'; entry: FileEntry; name: string; tags?: string[]; modified?: number };

export const folderRow = (folder: FileFolder): Row => ({
  id: folder.id, type: 'folder', folder, name: folder.name, tags: folder.tags, modified: folder.updated,
});
export const itemRow = (entry: FileEntry): Row => ({
  id: `${entry.folderId ?? ''}/${entry.key}`, type: 'item', entry, name: entry.name, tags: entry.tags, modified: entry.modified,
});

export function folderPath(folders: readonly FileFolder[], id: string | null) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const trail: FileFolder[] = [];
  for (let current = id ? byId.get(id) : undefined; current && trail.length < 64; current = current.parentId ? byId.get(current.parentId) : undefined) {
    trail.unshift(current);
  }
  return trail;
}

export function directRows(snapshot: FilesSnapshot, folder: string | null) {
  return {
    folders: snapshot.folders.filter(({ parentId }) => parentId === folder),
    items: folder ? snapshot.items.filter(({ folderId }) => folderId === folder) : [],
  };
}

// Until someone picks a layout, a folder of mostly pictures opens as a grid. Counted over the folder itself,
// so typing in the search field never flips the view.
export function folderLayout(items: readonly Pick<FileEntry, 'preview'>[] = [], chosen?: FilesView['layout']): 'list' | 'grid' {
  if (chosen === 'list' || chosen === 'grid') return chosen;
  return items.filter(({ preview }) => preview === 'image').length * 2 > items.length ? 'grid' : 'list';
}

export function sortRows(snapshot: FilesSnapshot, { sort, direction }: FilesView, locale: string) {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const comparators: Record<FilesView['sort'], (a: Row, b: Row) => number> = {
    modified: (a, b) => (a.modified ?? 0) - (b.modified ?? 0),
    labels: (a, b) => collator.compare(a.tags?.join(', ') ?? '', b.tags?.join(', ') ?? ''),
    kind: (a, b) => collator.compare(rowKind(a), rowKind(b)),
    count: (a, b) => rowCount(a) - rowCount(b),
    name: (a, b) => collator.compare(a.name, b.name),
  };
  const compare = comparators[sort];
  return [...snapshot.folders.map(folderRow), ...snapshot.items.map(itemRow)].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return compare(a, b) * (direction === 'asc' ? 1 : -1) || collator.compare(a.name, b.name);
  });
}

export const rowKind = (row: Row) => row.type === 'item' ? row.entry.kind : 'Folder';
const rowCount = (row: Row) => row.type === 'folder' ? row.folder.count ?? 0 : 0;

const kindIcons: Record<string, string> = {
  Folder: 'folder-3-line', PDF: 'file-pdf-line', Image: 'image-line', Video: 'film-line', Audio: 'music-2-line', Text: 'file-text-line',
  Document: 'file-word-line', Spreadsheet: 'file-excel-line', Presentation: 'slideshow-line', Page: 'pages-line',
};
export const kindIcon = (kind: string) => kindIcons[kind] ?? 'file-line';
