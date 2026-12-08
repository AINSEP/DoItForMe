import type { Note, NoteLink } from '@difm/contracts';
import type { NoteStorage } from '../core/storage.js';

function summary({ id, title, tags, revision, updatedAt }: Note) {
  return structuredClone({ id, title, tags, revision, updatedAt });
}

export function createMemoryNoteStorage(): NoteStorage {
  const notes = new Map<string, Note>();
  const recent = () => [...notes.values()].reverse().sort((a, b) => b.updatedAt - a.updatedAt);
  const conflict = () => new Error('This note changed or was removed. Reopen it to see the current version.');
  return {
    get: ({ id }) => structuredClone(notes.get(id)),
    find: ({ terms }) => {
      const prefixes = [...terms.matchAll(/"([^"]+)"\*/gu)].map((match) => match[1]!.toLowerCase());
      return recent().filter((note) => {
        const words = [note.title, note.body, ...note.tags].join(' ').toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
        return prefixes.every((prefix) => words.some((word) => word.startsWith(prefix)));
      }).slice(0, 51).map(summary);
    },
    backlinks: (link) => recent().filter(({ links }) => links.some((target) => sameLink(target, link))).slice(0, 50).map(summary),
    save: ({ note, previous }) => {
      if (notes.get(note.id)?.revision !== previous) throw conflict();
      if (note.links.some((link) => link.kind === 'note' && !notes.has(link.id))) throw new Error('A linked note is unavailable.');
      notes.set(note.id, structuredClone(note));
    },
    remove: ({ id, revision }) => {
      if (notes.get(id)?.revision !== revision) throw conflict();
      notes.delete(id);
      for (const note of notes.values()) note.links = note.links.filter((link) => !sameLink(link, { kind: 'note', id }));
    },
  };
}

function sameLink(left: NoteLink, right: NoteLink) {
  return left.kind === right.kind && left.id === right.id;
}
