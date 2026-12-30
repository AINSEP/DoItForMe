import type { StatementSync } from 'node:sqlite';
import type { FilesDatabase, FilesReporter } from './ports.js';
import type { Library, LibraryItem } from '../../core/index.js';
import { isSourceText, libraryFileHref } from '@difm/contracts/files';
import type { FileEntry, FileItemType, FileKindLabel, FilePreviewKind } from '@difm/contracts/files';
import type { OfficeItem } from '@difm/contracts';
import { officeFileKind, officeHref } from '@difm/contracts';
import { CommandRefusal } from '@difm/commands';

type Entry = Omit<FileEntry, 'folderId'> & { revision?: string | number };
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

export function libraryEntry(item: LibraryItem): Omit<FileEntry, 'folderId'> {
  const [kind, preview] = libraryKind(item);
  const media = item.kind === 'image' || item.kind === 'video';
  return {
    key: `library:${item.id}`, type: 'library', id: item.id, name: item.name, kind, preview, mime: item.mime, size: item.size,
    tags: [...item.tags], shared: item.shared, modified: Date.parse(item.created) || undefined, href: preview === 'pdf' ? `#/pdfs/${item.id}` : libraryFileHref(item.id),
    app: media ? '#/library-media' : '#/library', libraryId: item.id, ...(officeFileKind(item) ? { office: true } : {}),
    can: can(true, true, true),
  };
}

function versionedLibraryEntry(item: LibraryItem): Entry {
  return { ...libraryEntry(item), revision: item.sha256 };
}

function listLibrary(library: Library) {
  const entries: Entry[] = [];
  for (let offset = 0; ;) {
    const { items, more } = library.list({ limit: 100, offset });
    entries.push(...items.map(versionedLibraryEntry));
    if (!more || !items.length) return entries;
    offset += items.length;
  }
}

type OfficeRow = { id: string; kind: 'Document' | 'Spreadsheet'; title: string; updated: number; opened: number; revision: number };
type DeckRow = { id: string; title: string | null; revision: number };
type PageRow = { id: string; title: string | null; revision: number };

const officeEntry = ({ id, kind, title, updated, opened, revision }: OfficeRow): Entry => ({
  key: `office:${id}`, type: 'office', id, revision: JSON.stringify([revision, updated]), name: title, kind: kind === 'Document' ? 'Document' : 'Spreadsheet',
  preview: kind === 'Document' ? 'document' : 'sheet', modified: Math.max(updated, opened) || undefined,
  href: officeHref({ id, kind }), app: kind === 'Document' ? '#/office-docs' : '#/office-sheets', can: can(true, true, true),
});
const deckEntry = ({ id, title, revision }: DeckRow): Entry => ({
  key: `deck:${id}`, type: 'deck', id, revision, name: title || 'Untitled deck', kind: 'Presentation', preview: 'deck',
  href: `#/slides/${id}`, app: '#/slides', can: can(true, false, false),
});
const pageEntry = ({ id, title, revision }: PageRow): Entry => ({
  key: `page:${id}`, type: 'page', id, revision, name: title || 'Untitled page', kind: 'Page', preview: 'page',
  href: `#/view-${id}`, app: '#/custom', can: can(false, false, true),
});

export function missingSourceTable(error: unknown) {
  return error instanceof Error && error.message.startsWith('no such table:');
}

/** Read-only queries over the item tables other features own. A table that does not exist yet lists nothing. */
function lazyQueries(db: FilesDatabase, visibility: CatalogVisibility, report?: FilesReporter) {
  const prepared = new Map<string, StatementSync | null>();
  const query = <T>(name: string, sql: string): T[] => {
    if (!prepared.has(name)) {
      try { prepared.set(name, db.prepare(sql)); }
      catch (error) {
        if (!missingSourceTable(error)) report?.({ operation: 'files.catalog.prepare', error });
        return [];
      }
    }
    return (prepared.get(name)?.all() ?? []) as T[];
  };
  return {
    office: () => query<OfficeRow>('office', `SELECT id, kind, title, updated, opened, revision FROM office_items
      WHERE trashed = 0 AND (reference IS NULL OR reference NOT LIKE 'LIB:%')`),
    decks: () => query<DeckRow>('decks', `SELECT id, revision, json_extract(draft, '$.title') AS title FROM office_slide_decks ORDER BY rowid DESC`),
    pages: () => query<PageRow>('pages', `SELECT id, revision, json_extract(draft, '$.spec.title') AS title FROM editable_views
      WHERE saved = 1 AND pinned = 1 AND ${visibility.pages}`),
  };
}

export type CatalogVisibility = { pages: string };

export function createFileCatalog({ db, library, officeItem, visibility, report }: {
  db: FilesDatabase; report?: FilesReporter; library: Library; officeItem: (id: string) => OfficeItem | undefined; visibility: CatalogVisibility;
}) {
  const queries = lazyQueries(db, visibility, report);
  const sources: Record<FileItemType, () => Entry[]> = {
    library: () => listLibrary(library),
    office: () => queries.office().map(officeEntry),
    deck: () => queries.decks().map(deckEntry),
    page: () => queries.pages().map(pageEntry),
  };
  const list = () => Object.values(sources).flatMap((source) => {
    try { return source(); }
    catch (error) { report?.({ operation: 'files.catalog.list', error }); return []; }
  });
  const lookup = (key: string) => {
    const [type, id] = key.split(':') as [FileItemType, string];
    return type === 'library' ? getLibraryEntry(library, id)
      : type === 'office' ? getOfficeEntry(library, officeItem(id))
      : sources[type]?.().find((entry) => entry.key === key);
  };
  const find = (key: string) => {
    const item = lookup(key);
    if (!item) throw new CommandRefusal('INPUT', 'This item is unavailable.');
    return item;
  };
  return { list, lookup, find };
}

export type FileCatalog = ReturnType<typeof createFileCatalog>;

function getLibraryEntry(library: Library, id: string) {
  const item = library.get({ id });
  return item && versionedLibraryEntry(item);
}

function getOfficeEntry(library: Library, item: OfficeItem | undefined) {
  if (!item || item.trashed) return;
  return item.reference?.startsWith('LIB:') ? getLibraryEntry(library, item.reference.slice(4)) : officeEntry(item);
}
