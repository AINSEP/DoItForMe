import { scopedRecordCommand } from '../commands/scoped.ts';
import { noteDraft, noteId, noteQuery } from '@difm/notes';
import { z } from 'zod';
import type { DesktopNotes } from './service.ts';

const searchInput = z.strictObject({ query: noteQuery.shape.query.optional(), id: noteId.optional() });
const renameInput = z.strictObject({ id: noteId, revision: z.number().int().positive(), title: noteDraft.shape.title });

export function buildNotesTools({ service }: { service: DesktopNotes }) {
  const { notes, changed } = service;
  return [
    scopedRecordCommand({ id: 'note.search', input: searchInput, risk: 'read',
      description: 'Search local notes by text. Pass an exact note UUID to read its revision, links and up to 12,000 characters.',
      run: ({ data }) => {
        if (!data.id) return service.notes.find({ query: data.query ?? '' });
        const { body, ...note } = service.notes.get({ id: data.id });
        return { ...note, body: body.slice(0, 12_000), truncated: body.length > 12_000 };
      } }),
    scopedRecordCommand({ id: 'note.rename', input: renameInput, risk: 'local-reversible',
      description: 'Rename a local note at the user’s request. Use the open record ID if supplied and read its current revision with note_search first.',
      run: ({ data }) => {
        const note = notes.get({ id: data.id });
        const saved = notes.update({ id: note.id, revision: data.revision, title: data.title,
          body: note.body, tags: note.tags, links: note.links });
        changed();
        return { id: saved.id, title: saved.title, revision: saved.revision };
      } }),
  ];
}
