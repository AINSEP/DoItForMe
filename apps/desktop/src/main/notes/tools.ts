import { noteId, noteQuery } from '@difm/notes';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import type { DesktopNotes } from './service.ts';

export function desktopNoteTool<S extends z.ZodType>({ id, description, schema, readOnly, run }: {
  id: string; description: string; schema: S; readOnly: boolean;
  run: (input: { data: z.output<S>; runId: string }) => unknown;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: z.toJSONSchema(schema) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run: caller }) => {
      const result = schema.safeParse(input);
      if (!result.success) throw new ToolInputError({ message: result.error.issues[0]?.message ?? 'Invalid input.' });
      try { return await run({ data: result.data, runId: caller.id }); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The operation failed.' }); }
    },
  };
}

const searchInput = z.strictObject({ query: noteQuery.shape.query.optional(), id: noteId.optional() });
export function buildNotesTools({ service }: { service: DesktopNotes }) {
  return [
    desktopNoteTool({ id: 'note_search', schema: searchInput, readOnly: true,
      description: 'Search local notes by text. Pass an exact note UUID to read its revision, links and up to 12,000 characters.',
      run: ({ data }) => {
        if (!data.id) return service.notes.find({ query: data.query ?? '' });
        const { body, ...note } = service.notes.get({ id: data.id });
        return { ...note, body: body.slice(0, 12_000), truncated: body.length > 12_000 };
      } }),
  ];
}
