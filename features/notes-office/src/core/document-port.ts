import type { LibraryEntry, NotesLibraryPreview, Note } from '@difm/contracts';

export type ImportedDocument = { title: string; format: string } & ({ text: string } | { bytes: Uint8Array });
export interface Documents {
  list(input: { query: string }): LibraryEntry[];
  get(input: { id: string }): LibraryEntry | undefined;
  text(input: { id: string }): { title: string; format: string; body: string };
  image(input: { id: string }): string;
  add(input: { document: ImportedDocument }): LibraryEntry;
}
export interface NotesPdfPort {
  list(): { id: string; name: string; status: string }[];
  isShared(input: { id: string }): boolean;
}

export function listLibrary({ documents, pdfs, notes, query }: {
  documents: Pick<Documents, 'list'>; pdfs: NotesPdfPort; notes: { find(input: { query: string }): { notes: Pick<Note, 'id' | 'title'>[] } }; query: string;
}): LibraryEntry[] {
  const pdfEntries = pdfs.list().filter(({ name }) => name.toLowerCase().includes(query.toLowerCase())).slice(0, 100)
    .map(({ id, name, status }): LibraryEntry => ({ id, title: name, kind: 'pdf', format: 'PDF', image: false, shared: status === 'shared' }));
  const noteEntries = notes.find({ query }).notes
    .map(({ id, title }): LibraryEntry => ({ id, title, kind: 'note', format: 'Note', image: false }));
  return [...documents.list({ query }), ...pdfEntries, ...noteEntries];
}

export function documentPreview({ title, body, markdown }: { title: string; body: string; markdown: boolean }): NotesLibraryPreview {
  const limit = 120_000;
  return { title, markdown, text: body.slice(0, limit), truncated: body.length > limit };
}

export const maxDocumentText = 480_000;
