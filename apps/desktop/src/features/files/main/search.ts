import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { Library } from '@difm/library';
import type { FileEntry, FileFolder } from '../contracts/index.ts';
import { filesHash } from '../contracts/index.ts';
import type { bindWordReader } from '../../../main/notes/adapters/word.ts';
import type { LibraryFileStore } from '../../../main/library/files.ts';
import { readLibraryText } from '../../../main/library/text.ts';
import { folderPath } from './service.ts';

export type FileMatch = {
  key: string; name: string; kind: string; folder: string; folderId: string | null; href: string; files: string;
  match: 'name' | 'content'; excerpt?: string;
};
type TextPorts = { db: DatabaseSync; library: Library; files: LibraryFileStore; readWord?: ReturnType<typeof bindWordReader> };

const words = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const stop = new Set(['my', 'the', 'a', 'an', 'of', 'file', 'files', 'where', 'is', 'whats', 'what', 'find', 'in', 'to', 'for']);

/** How well a name matches: every query word found counts, a whole-phrase hit counts more. */
export function nameScore(name: string, query: string) {
  const target = words(name).join(' ');
  const terms = words(query).filter((term) => !stop.has(term));
  if (!terms.length) return 0;
  const found = terms.filter((term) => target.includes(term)).length;
  if (!found) return 0;
  return found / terms.length + (target.includes(terms.join(' ')) ? 1 : 0);
}

function excerptAround(text: string, query: string) {
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return undefined;
  return text.slice(Math.max(0, index - 60), index + query.length + 60).replace(/\s+/gu, ' ').trim();
}

/** Bounded text reads for content search: text files, Word documents and quick-note Docs. */
export function bindContentReader({ db, library, files, readWord }: TextPorts) {
  const cache = new Map<string, string>();
  let note: StatementSync | null | undefined;
  const noteBody = (id: string) => {
    if (note === undefined) {
      try { note = db.prepare('SELECT body FROM notes WHERE id = ?'); } catch { note = null; }
    }
    return (note?.get(id) as { body?: string } | undefined)?.body;
  };
  return async (entry: Omit<FileEntry, 'folderId'>) => {
    if (cache.has(entry.key)) return cache.get(entry.key);
    let text: string | undefined;
    if (entry.type === 'office') text = noteBody(entry.id);
    if (entry.type === 'library' && (entry.preview === 'text' || entry.preview === 'document')) {
      const item = library.get({ id: entry.id });
      text = item ? (await readLibraryText({ item, files, readWord, maxChars: 20_000 }).catch(() => null))?.text : undefined;
    }
    if (cache.size > 400) cache.clear();
    cache.set(entry.key, text ?? '');
    return text;
  };
}

function match(entry: FileEntry, folders: readonly FileFolder[], kind: FileMatch['match'], excerpt?: string): FileMatch {
  return {
    key: entry.key, name: entry.name, kind: entry.kind, folder: folderPath(folders, entry.folderId), folderId: entry.folderId,
    href: entry.href, files: filesHash({ folder: entry.folderId, item: entry.key }), match: kind, ...(excerpt ? { excerpt } : {}),
  };
}

export async function locateFiles({ items, folders, query, limit, read }: {
  items: readonly FileEntry[]; folders: readonly FileFolder[]; query: string; limit: number;
  read: (entry: FileEntry) => Promise<string | undefined>;
}) {
  const byName = items.map((entry) => ({ entry, score: nameScore(entry.name, query) }))
    .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  const named = new Set(byName.map(({ entry }) => entry.key));
  const results = byName.map(({ entry }) => match(entry, folders, 'name'));
  const phrase = query.trim();
  const candidates = items.filter((entry) => !named.has(entry.key) && (entry.type === 'office' || entry.preview === 'text' || entry.preview === 'document'));
  for (const entry of candidates.slice(0, 150)) {
    if (results.length >= limit) break;
    const excerpt = excerptAround((await read(entry)) ?? '', phrase);
    if (excerpt) results.push(match(entry, folders, 'content', excerpt));
  }
  return results;
}
