import { z } from 'zod';

export const noteId = z.uuid();
export const noteLink = z.strictObject({ kind: z.enum(['note', 'task', 'pdf', 'document']), id: noteId });
export const noteBody = z.string().max(120_000);
export const noteDraft = z.strictObject({
  title: z.string().trim().min(1).max(160),
  body: noteBody,
  tags: z.array(z.string().trim().min(1).max(48)).max(30),
  links: z.array(noteLink).max(40),
});
export const noteQuery = z.strictObject({ query: z.string().trim().max(240) });
export const noteUpdate = noteDraft.extend({ id: noteId, revision: z.number().int().positive() });
export type NoteDraft = z.infer<typeof noteDraft>;
export type NoteLink = z.infer<typeof noteLink>;
export type Note = NoteDraft & { id: string; revision: number; updatedAt: number };
export type NoteSummary = Pick<Note, 'id' | 'title' | 'tags' | 'updatedAt' | 'revision'>;
export type NotePage = { notes: NoteSummary[]; truncated: boolean };
export type NoteStorage = {
  get(input: { id: string }): Note | undefined;
  find(input: { terms: string }): NoteSummary[];
  backlinks(input: NoteLink): NoteSummary[];
  save(input: { note: Note; previous?: number }): void;
  remove(input: { id: string; revision: number }): void;
};
