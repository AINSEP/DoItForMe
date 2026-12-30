import type { z } from 'zod';
import { filesHash, type FileEntry, type FileFolder, type FilesSnapshot, type searchInput } from '@difm/contracts/files';
import { folderPath } from './file-folders.js';

export type FileMatch = {
  key: string; name: string; kind: string; folder: string; folderId: string | null; href: string; files: string;
  match: 'name' | 'label' | 'content'; excerpt?: string;
};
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

const searchReadConcurrency = 2;

function match(entry: FileEntry, folders: readonly FileFolder[], kind: FileMatch['match'], excerpt?: string): FileMatch {
  return {
    key: entry.key, name: entry.name, kind: entry.kind, folder: folderPath(folders, entry.folderId), folderId: entry.folderId,
    href: filesHash({ folder: entry.folderId, item: entry.key, viewer: true }), files: filesHash({ folder: entry.folderId, item: entry.key }), match: kind, ...(excerpt ? { excerpt } : {}),
  };
}

export async function locateFiles({ items, folders, query, limit, read }: {
  items: readonly FileEntry[]; folders: readonly FileFolder[]; query: string; limit: number;
  read: (entry: FileEntry) => Promise<string | undefined>;
}) {
  const unique = [...new Map([...items].reverse().map((entry) => [entry.key, entry])).values()];
  const byName = unique.map((entry) => {
    const name = nameScore(entry.name, query);
    const label = nameScore((entry.tags ?? []).join(' '), query);
    return { entry, score: Math.max(name, label), match: name >= label ? 'name' as const : 'label' as const };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  const named = new Set(byName.map(({ entry }) => entry.key));
  const results = byName.map(({ entry, match: kind }) => match(entry, folders, kind));
  const candidates = unique.filter((entry) => !named.has(entry.key) && hasSearchableText(entry));
  for (let offset = 0; offset < candidates.length && results.length < limit; offset += searchReadConcurrency) {
    const batch = await Promise.all(candidates.slice(offset, offset + searchReadConcurrency).map(async (entry) => {
      const excerpt = excerptAround((await read(entry)) ?? '', query);
      return excerpt ? match(entry, folders, 'content', excerpt) : undefined;
    }));
    for (const found of batch) if (found && results.length < limit) results.push(found);
  }
  return results;
}

function hasSearchableText(entry: FileEntry) {
  return entry.type === 'office' || entry.preview === 'text' || entry.preview === 'document';
}

function exactLabel(value: string) {
  return value.normalize('NFC').toLowerCase();
}

function normalized(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/gu, '');
}

export async function searchFolders(snapshot: FilesSnapshot, input: z.output<typeof searchInput>, read: (entry: FileEntry) => Promise<string | undefined>) {
  const { folderId = null, everywhere = folderId === null } = input;
  const query = normalized(input.query ?? '');
  const label = exactLabel(input.label ?? '');
  const hasLabel = (tags?: string[]) => !label || Boolean(tags?.some((tag) => exactLabel(tag) === label));
  const contains = (text: string) => normalized(text).includes(query);
  const metadata = (entry: { name: string; tags?: string[] }) => contains(entry.name) || entry.tags?.some(contains);
  const folders = snapshot.folders.filter((folder) => (everywhere || folder.parentId === folderId) && hasLabel(folder.tags) && metadata(folder));
  const inScope = (entry: FileEntry) => everywhere ? entry.folderId !== null || input.includeLoose
    : folderId !== null && entry.folderId === folderId;
  const candidates = snapshot.items.filter((entry) => inScope(entry) && hasLabel(entry.tags));
  const items: FileEntry[] = [];
  for (let offset = 0; offset < candidates.length; offset += searchReadConcurrency) {
    const batch = await Promise.all(candidates.slice(offset, offset + searchReadConcurrency).map(async (entry) => {
      if (metadata(entry) || (hasSearchableText(entry) && contains((await read(entry)) ?? ''))) return entry;
    }));
    for (const found of batch) if (found) items.push(found);
  }
  return { folders, items };
}
