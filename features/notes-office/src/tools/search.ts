import { defineCommand, jsonOutput, type Caller } from '@difm/commands';
import { noteDraft, noteId, noteQuery } from '@difm/contracts';
import { z } from 'zod';
import type { DesktopNotes } from '../core/service.js';

const searchInput = z.strictObject({ query: noteQuery.shape.query.optional(), id: noteId.optional() });
const renameInput = z.strictObject({ id: noteId, revision: z.number().int().positive(), title: noteDraft.shape.title });

export function buildNotesTools<C extends Caller>({ service, isSticky, requireChat }: { service: DesktopNotes; isSticky?: (id: string) => boolean; requireChat: (caller: C) => unknown }) {
  const command = defineCommand<C>();
  const forChat = <T>(run: () => T, caller: C): T => {
    requireChat(caller);
    return run();
  };
  const { notes, changed } = service;
  return [
    command({ output: jsonOutput, id: 'note.search', input: searchInput, risk: 'read',
      description: 'Search local notes and stickies by text. Pass an exact note UUID to read its revision, links and up to 12,000 characters.',
      apply: (data, caller) => forChat(() => {
        if (!data.id) return service.notes.find({ query: data.query ?? '' });
        const { body, ...note } = service.notes.get({ id: data.id });
        return { ...note, ...(isSticky?.(data.id) && { sticky: true }), body: body.slice(0, 12_000), truncated: body.length > 12_000 };
      }, caller) }),
    command({ output: jsonOutput, id: 'note.rename', input: renameInput, risk: 'local-reversible',
      description: 'Rename a local note at the user’s request. Use the open record ID if supplied and read its current revision with note_search first.',
      apply: (data, caller) => forChat(() => {
        const note = notes.get({ id: data.id });
        const saved = notes.update({ id: note.id, revision: data.revision, title: data.title,
          body: note.body, tags: note.tags, links: note.links });
        changed();
        return { id: saved.id, title: saved.title, revision: saved.revision };
      }, caller) }),
  ];
}
