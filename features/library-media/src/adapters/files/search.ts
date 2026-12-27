import type { StatementSync } from 'node:sqlite';
import type { FilesDatabase, FilesReporter } from './ports.js';
import { missingSourceTable } from './catalog.js';
import type { Library, LibraryItem } from '../../core/index.js';
import type { FileEntry } from '@difm/contracts/files';

export type ReadText = (item: LibraryItem) => Promise<{ text: string } | null>;
type TextPorts = { db: FilesDatabase; report?: FilesReporter; library: Library; readText: ReadText };

/** Bounded text reads for content search: text files, Word documents and quick-note Docs. */
export function bindContentReader({ db, library, readText, report }: TextPorts) {
  const cache = new Map<string, Promise<string | undefined>>();
  let note: StatementSync | null | undefined;
  const noteBody = (id: string) => {
    if (note === undefined) {
      try { note = db.prepare('SELECT body FROM notes WHERE id = ?'); }
      catch (error) {
        if (!missingSourceTable(error)) report?.({ operation: 'files.read.note', error });
        note = null;
      }
    }
    return (note?.get(id) as { body?: string } | undefined)?.body;
  };
  return async (entry: Omit<FileEntry, 'folderId'>) => {
    if (entry.type === 'office') return noteBody(entry.id);
    if (entry.type !== 'library' || (entry.preview !== 'text' && entry.preview !== 'document')) return;
    const item = library.get({ id: entry.id });
    if (!item) return;
    const key = `${item.sha256}:${entry.name}`;
    const existing = cache.get(key);
    if (existing) return existing;
    const pending = readText(item).then((result) => result?.text).catch((error: unknown) => {
      report?.({ operation: 'files.read.content', error });
      cache.delete(key);
      return undefined;
    });
    if (cache.size >= 2_000) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(key, pending);
    return pending;
  };
}
