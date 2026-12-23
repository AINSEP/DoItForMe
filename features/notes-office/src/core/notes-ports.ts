import type { z } from 'zod';
import type { Note, NoteDraft, NoteLink, NotePage, NoteSummary, StickyBounds, StickyMetadata, StickyNote, stickyPatch } from '@difm/contracts';

export type StickyActor = { actor: 'agent' | 'user' | 'system'; turn?: string; operationId?: string };

export type Notes = {
  get(input: { id: string }): Note;
  find(input: { query: string }): NotePage;
  backlinks(input: NoteLink): NoteSummary[];
  create(input: NoteDraft): Note;
  update(input: NoteDraft & { id: string; revision: number }): Note;
  append(input: { id: string; revision: number; markdown: string }): Note;
  restore(input: { note: Note; expected: number }): void;
  remove(input: { id: string; revision: number }): void;
};

export type Stickies = {
  desktopAvailable: boolean;
  get(id: string): StickyNote;
  find(id: string): StickyNote | undefined;
  list(query?: string): StickyNote[];
  pinned(): StickyNote[];
  create(input: { text: string; color: StickyMetadata['color'] }): StickyNote;
  update(input: z.infer<typeof stickyPatch>): StickyNote;
  move(input: { id: string; position: number }): StickyNote;
  pin(input: { id: string; pinned: boolean; bounds?: StickyBounds | undefined }): StickyNote;
  toTodo(input: { id: string }, caller: { actor: 'agent' | 'user' }): { id: string; noteId: string };
  saveBounds(id: string, bounds: StickyBounds): void;
  remove(id: string, caller: StickyActor): void;
};
