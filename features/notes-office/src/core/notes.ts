import { noteBody, noteDraft, noteUpdate, type NoteDraft } from '@difm/contracts';
import type { NoteStorage } from './storage.js';

type Ports = { storage: NoteStorage; now: () => number; newId: () => string };

function normalize({ draft, id }: { draft: NoteDraft; id: string }) {
  const tags = [...new Set(draft.tags.map((tag) => tag.toLowerCase()))];
  const links = [...new Map(draft.links.map((link) => [`${link.kind}:${link.id}`, link])).values()];
  if (links.some((link) => link.kind === 'note' && link.id === id)) throw new Error('A note cannot link to itself.');
  return { ...draft, tags, links };
}

export function ftsTerms({ query }: { query: string }) {
  return (query.match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).slice(0, 12).map((word) => `"${word}"*`).join(' AND ');
}

export function createNotes({ storage, now, newId }: Ports) {
  const findById = (id: string) => storage.get({ id });
  const get = ({ id }: { id: string }) => {
    const note = findById(id);
    if (!note) throw new Error('This note is unavailable.');
    return note;
  };
  return {
    get, findById,
    find: ({ query }: { query: string }) => {
      const terms = ftsTerms({ query });
      const matches = query.trim() && !terms ? [] : storage.find({ terms });
      return { notes: matches.slice(0, 50), truncated: matches.length > 50 };
    },
    backlinks: storage.backlinks,
    create: (input: NoteDraft) => {
      const id = newId();
      const draft = normalize({ draft: noteDraft.parse(input), id });
      const note = { ...draft, id, revision: 1, updatedAt: now() };
      storage.save({ note });
      return note;
    },
    update: (input: NoteDraft & { id: string; revision: number }) => {
      const { id, revision, ...body } = noteUpdate.parse(input);
      const note = { ...normalize({ draft: body, id }), id, revision: revision + 1, updatedAt: now() };
      storage.save({ note, previous: revision });
      return note;
    },
    append: ({ id, revision, markdown }: { id: string; revision: number; markdown: string }) => {
      const note = get({ id });
      if (note.revision !== revision) throw new Error('This note changed. Read the current revision before appending.');
      const body = noteBody.parse([note.body, markdown].filter(Boolean).join('\n\n'));
      const saved = { ...note, body, revision: revision + 1, updatedAt: now() };
      storage.save({ note: saved, previous: revision });
      return saved;
    },
    restore: ({ note, expected }: { note: ReturnType<typeof get>; expected: number }) => {
      storage.save({ note: { ...note, revision: expected + 1, updatedAt: now() }, previous: expected });
    },
    remove: storage.remove,
  };
}

export type Notes = ReturnType<typeof createNotes>;
