import type { Note, NoteLink, NoteSummary } from '@difm/contracts';

export type NoteStorage = {
  get(input: { id: string }): Note | undefined;
  find(input: { terms: string }): NoteSummary[];
  backlinks(input: NoteLink): NoteSummary[];
  save(input: { note: Note; previous?: number }): void;
  remove(input: { id: string; revision: number }): void;
};
