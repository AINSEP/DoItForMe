import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { Library, LibraryItem } from '@difm/library';
import { isSourceText, libraryFileHref } from '../contracts/index.ts';
import type { FileEntry, FileItemType, FileKindLabel, FilePreviewKind } from '../contracts/index.ts';
import type { OfficeItem } from '../../../contracts/office.ts';
import { officeFileKind, officeHref } from '../../../contracts/office.ts';

type Entry = Omit<FileEntry, 'folderId'>;
const can = (rename: boolean, duplicate: boolean, remove: boolean) => ({ rename, duplicate, delete: remove });
const textTypes = new Set(['application/json', 'application/x-subrip', 'application/xml']);

const officeKinds = { Document: ['Document', 'document'], Spreadsheet: ['Spreadsheet', 'sheet'] } as const;

function libraryKind(item: LibraryItem): readonly [FileKindLabel, FilePreviewKind] {
  const office = officeFileKind(item);
  if (office) return officeKinds[office];
  if (item.mime === 'application/pdf') return ['PDF', 'pdf'];
  if (item.kind === 'image') return ['Image', 'image'];
  if (item.kind === 'video') return ['Video', 'video'];
  if (item.mime.startsWith('audio/')) return ['Audio', 'audio'];
  if (/presentation|powerpoint/u.test(item.mime)) return ['Presentation', 'none'];
  return otherLibraryKind(item);
}

function otherLibraryKind(item: LibraryItem): readonly [FileKindLabel, FilePreviewKind] {
  if (item.mime.startsWith('text/') || textTypes.has(item.mime) || isSourceText(item.name)) return ['Text', 'text'];
  if (item.mime === 'application/msword') return ['Document', 'text'];
  if (item.kind === 'document') return ['Document', 'none'];
  return ['File', 'none'];
}

export function libraryEntry(item: LibraryItem): Entry {
  const [kind, preview] = libraryKind(item);
  const media = item.kind === 'image' || item.kind === 'video';
  return {
    key: `library:${item.id}`, type: 'library', id: item.id, name: item.name, kind, preview, mime: item.mime, size: item.size,
    tags: [...item.tags], shared: item.shared, modified: Date.parse(item.created) || undefined, href: preview === 'pdf' ? `#/pdfs/${item.id}` : libraryFileHref(item.id),
    app: media ? '#/library-media' : '#/library', libraryId: item.id, ...(officeFileKind(item) ? { office: true } : {}),
    can: can(true, true, true),
  };
}

function listLibrary(library: Library) {
  const entries: Entry[] = [];
  for (let offset = 0; ;) {
    const { items, more } = library.list({ limit: 100, offset });
    entries.push(...items.map(libraryEntry));
    if (!more || !items.length) return entries;
    offset += items.length;
  }
}

type OfficeRow = { id: string; kind: 'Document' | 'Spreadsheet'; title: string; updated: number; opened: number };
type DeckRow = { id: string; title: string | null };
type BoardRow = { id: string; title: string; updated: number; cover: string | null };
type PageRow = { id: string; title: string | null };

const officeEntry = ({ id, kind, title, updated, opened }: OfficeRow): Entry => ({
  key: `office:${id}`, type: 'office', id, name: title, kind: kind === 'Document' ? 'Document' : 'Spreadsheet',
  preview: kind === 'Document' ? 'document' : 'sheet', modified: Math.max(updated, opened) || undefined,
  href: officeHref({ id, kind }), app: kind === 'Document' ? '#/office-docs' : '#/office-sheets', can: can(true, true, true),
});
const deckEntry = ({ id, title }: DeckRow): Entry => ({
  key: `deck:${id}`, type: 'deck', id, name: title || 'Untitled deck', kind: 'Presentation', preview: 'deck',
  href: `#/slides/${id}`, app: '#/slides', can: can(true, false, false),
});
const boardEntry = ({ id, title, updated, cover }: BoardRow): Entry => ({
  key: `board:${id}`, type: 'board', id, name: title, kind: 'Design board', preview: 'board', modified: updated,
  href: `#/design/${id}`, app: '#/design', ...(cover?.startsWith('data:image/') ? { cover } : {}), can: can(true, false, true),
});
const pageEntry = ({ id, title }: PageRow): Entry => ({
  key: `page:${id}`, type: 'page', id, name: title || 'Untitled page', kind: 'Page', preview: 'page',
  href: `#/view-${id}`, app: '#/custom', can: can(false, false, true),
});

/** Read-only queries over the item tables other features own. A table that does not exist yet lists nothing. */
function lazyQueries(db: DatabaseSync, visibility: CatalogVisibility) {
  const prepared = new Map<string, StatementSync | null>();
  const query = <T>(name: string, sql: string): T[] => {
    if (!prepared.has(name)) {
      try { prepared.set(name, db.prepare(sql)); } catch { return []; }
    }
    return (prepared.get(name)?.all() ?? []) as T[];
  };
  return {
    office: () => query<OfficeRow>('office', `SELECT id, kind, title, updated, opened FROM office_items
      WHERE trashed = 0 AND (reference IS NULL OR reference NOT LIKE 'LIB:%')`),
    decks: () => query<DeckRow>('decks', `SELECT id, json_extract(draft, '$.title') AS title FROM office_slide_decks ORDER BY rowid DESC`),
    boards: () => query<BoardRow>('boards', `SELECT b.id, b.title, b.updated,
      (SELECT thumbnail FROM design_screens s WHERE s.board_id = b.id ORDER BY sort LIMIT 1) AS cover
      FROM design_boards b WHERE ${visibility.boards}`),
    pages: () => query<PageRow>('pages', `SELECT id, json_extract(draft, '$.spec.title') AS title FROM editable_views
      WHERE saved = 1 AND pinned = 1 AND ${visibility.pages}`),
  };
}

export type CatalogVisibility = { boards: string; pages: string };

export function createFileCatalog({ db, library, officeItem, visibility }: {
  db: DatabaseSync; library: Library; officeItem: (id: string) => OfficeItem; visibility: CatalogVisibility;
}) {
  const queries = lazyQueries(db, visibility);
  const sources: Record<FileItemType, () => Entry[]> = {
    library: () => listLibrary(library),
    office: () => queries.office().map(officeEntry),
    deck: () => queries.decks().map(deckEntry),
    board: () => queries.boards().map(boardEntry),
    page: () => queries.pages().map(pageEntry),
  };
  const list = () => Object.values(sources).flatMap((source) => {
    try { return source(); } catch { return []; }
  });
  const find = (key: string) => {
    const [type, id] = key.split(':') as [FileItemType, string];
    const item = type === 'library' ? getLibraryEntry(library, id)
      : type === 'office' ? getOfficeEntry(library, officeItem(id))
      : sources[type]?.().find((entry) => entry.key === key);
    if (!item) throw new Error('This item is unavailable.');
    return item;
  };
  return { list, find };
}

export type FileCatalog = ReturnType<typeof createFileCatalog>;

function getLibraryEntry(library: Library, id: string) {
  const item = library.get({ id });
  return item && libraryEntry(item);
}

function getOfficeEntry(library: Library, item: OfficeItem) {
  if (item.trashed) return;
  return item.reference?.startsWith('LIB:') ? getLibraryEntry(library, item.reference.slice(4)) : officeEntry(item);
}
