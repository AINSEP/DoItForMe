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
      description: 'Search local notes and stickies by text, or read one note\'s revision, links, and body (up to 12,000 chars) by exact UUID.\nUse when: Finding notes by keyword in chat or reading a specific note by id to inspect its body and revision before note.rename or note.update.\nDon\'t use when: Listing Office Documents — use doc.list instead; listing Stickies with colors, order, and pin bounds — use stickies.list instead.\nArguments: Optional query (string, max 240 chars; used when id is omitted) or optional id (note UUID; reads that single note).\nReturns: When id is omitted, NotePage ({ notes, truncated }); when id is given, the note with id, title, tags, links, revision, updatedAt, body (up to 12,000 chars), truncated (boolean), and sticky: true if applicable.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if called outside an active chat or on invalid UUID/query, Error if id is not found, or UNAVAILABLE if disabled.\nKeywords: search notes, read note, find sticky text, lookup note revision. Examples: "Search my notes for travel plans"; "Read the contents of my packing list note".',
      apply: (data, caller) => forChat(() => {
        if (!data.id) return service.notes.find({ query: data.query ?? '' });
        const { body, ...note } = service.notes.get({ id: data.id });
        return { ...note, ...(isSticky?.(data.id) && { sticky: true }), body: body.slice(0, 12_000), truncated: body.length > 12_000 };
      }, caller) }),
    command({ output: jsonOutput, id: 'note.rename', input: renameInput, risk: 'local-reversible',
      description: 'Rename a local note while preserving its existing body, tags, and links.\nUse when: Changing only the title of a local note after reading its current id and revision with note.search or note.get.\nDon\'t use when: Changing the body, tags, or links — use note.update instead; renaming an Office Document — use doc.rename instead.\nArguments: id (UUID from note.search or note.list), revision (positive integer matching current revision), and title (trimmed string, 1-160 chars).\nReturns: Object with id, title, and updated revision.\nSide effects: Updates the note\'s title, increments revision, and notifies listeners. Does not alter body, tags, or links.\nFails when: Throws CommandRefusal with code INPUT outside an active chat or on invalid arguments, Error if note is missing or revision is stale, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: rename note, change note title, retitle markdown note. Examples: "Rename my Scratchpad note to Q3 Ideas"; "Change the title of that note".',
      apply: (data, caller) => forChat(() => {
        const note = notes.get({ id: data.id });
        const saved = notes.update({ id: note.id, revision: data.revision, title: data.title,
          body: note.body, tags: note.tags, links: note.links });
        changed();
        return { id: saved.id, title: saved.title, revision: saved.revision };
      }, caller) }),
  ];
}
