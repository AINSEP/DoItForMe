import { noteDraft, noteId, noteQuery } from '@difm/notes';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import type { DesktopNotes } from './service.ts';

export function desktopNoteTool<S extends z.ZodType>({ id, description, schema, readOnly, example, run }: {
  id: string; description: string; schema: S; readOnly: boolean; example?: z.input<S>;
  run: (input: { data: z.output<S>; runId: string; signal: AbortSignal }) => unknown;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: { ...z.toJSONSchema(schema, { io: 'input' }), ...(example === undefined ? {} : { examples: [example] }) } },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run: caller, signal }) => {
      const result = schema.safeParse(input);
      if (!result.success) throw new ToolInputError({ message: result.error.issues[0]?.message ?? 'Invalid input.' });
      try { return await run({ data: result.data, runId: caller.id, signal }); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The operation failed.' }); }
    },
  };
}

const searchInput = z.strictObject({ query: noteQuery.shape.query.optional(), id: noteId.optional() });
const renameInput = z.strictObject({ id: noteId, revision: z.number().int().positive(), title: noteDraft.shape.title });
const appendInput = z.strictObject({ id: noteId, revision: z.number().int().positive(), markdown: z.string().trim().min(1).max(20_000) });

export function buildNotesTools({ service }: { service: DesktopNotes }) {
  const { notes, changed } = service;
  return [
    desktopNoteTool({ id: 'note_search', schema: searchInput, readOnly: true,
      description: 'Search local notes and stickies by text. Pass an exact note UUID to read its revision, links and up to 12,000 characters.',
      run: ({ data }) => {
        if (!data.id) return service.notes.find({ query: data.query ?? '' });
        const { body, ...note } = service.notes.get({ id: data.id });
        return { ...note, body: body.slice(0, 12_000), truncated: body.length > 12_000, ...(service.stickies?.find(data.id) && { sticky: true }) };
      } }),
    desktopNoteTool({ id: 'note_rename', schema: renameInput, readOnly: false,
      description: 'Rename a local note at the user’s request. Use the open record ID if supplied and read its current revision with note_search first.',
      run: ({ data }) => {
        const note = notes.get({ id: data.id });
        const saved = notes.update({ id: note.id, revision: data.revision, title: data.title,
          body: note.body, tags: note.tags, links: note.links });
        changed();
        return { id: saved.id, title: saved.title, revision: saved.revision };
      } }),
    desktopNoteTool({ id: 'note_append', schema: appendInput, readOnly: false,
      description: 'Append Markdown to a note at the user’s request. Read the current note and revision with note_search first.',
      run: ({ data }) => {
        const { id, revision } = notes.append(data);
        changed();
        return { id, revision, path: `#/notes/${id}` };
      } }),
  ];
}
