import type { DocumentSourceRef, NotesLibraryPreview, LinkOption, NotesMutation, NoteDraft, NoteLink } from '@difm/contracts';
import type { Notes } from './notes-ports.js';
import { documentPreview, listLibrary, type Documents, type NotesPdfPort } from './document-port.js';

type Actor = { actor: 'agent' | 'user' | 'system'; turn?: string; operationId?: string };
export type NotesServicePorts = {
  notes: Notes; documents: Documents; pdfs: NotesPdfPort; changed: () => void;
  tasks: {
    detail(input: { id: string }): unknown;
    list(input: Record<string, never>): { id: string; title: string }[];
    forAssistant<T extends { id: string; title: string }>(task: T): T & { externalContent?: unknown };
  };
  moveToTrash(kind: 'note' | 'document' | 'library', id: string, actor: Actor): void;
  isLegacyDocument(id: string): boolean;
};
type Ports = NotesServicePorts;

function assertLink({ link, notes, documents, pdfs, tasks }: Pick<Ports, 'notes' | 'documents' | 'pdfs' | 'tasks'> & { link: NoteLink }) {
  switch (link.kind) {
    case 'note': notes.get(link); return;
    case 'task': tasks.detail(link); return;
    case 'document': if (documents.get(link)) return; break;
    case 'pdf': if (pdfs.list().some(({ id }) => id === link.id)) return; break;
  }
  throw new Error('A linked Library item is unavailable.');
}

function linkedTasks({ tasks, query, actor }: { tasks: Ports['tasks']; query: string; actor: Actor['actor'] }): LinkOption[] {
  return tasks.list({}).filter(({ title }) => title.toLowerCase().includes(query.toLowerCase())).slice(0, 100)
    .map(({ id, title }) => {
      const option = { id, title, kind: 'task' as const };
      return actor === 'agent' ? tasks.forAssistant(option) : option;
    });
}

export function createDesktopNotes({ notes, documents, pdfs, tasks, changed, moveToTrash, isLegacyDocument }: Ports) {
  const library = ({ query }: { query: string }) => listLibrary({ notes, documents, pdfs, query });
  const assertLinks = ({ links }: Pick<NoteDraft, 'links'>) => {
    for (const link of links) assertLink({ link, notes, documents, pdfs, tasks });
  };
  const mutate = (input: NotesMutation, actor: Actor = { actor: 'user' }) => {
    if (input.operation === 'remove') {
      if (notes.get(input).revision !== input.revision) throw new Error('This note changed. Reopen it and try again.');
      moveToTrash('note', input.id, actor);
      return null;
    }
    if (input.operation === 'create') {
      const { operation: _operation, ...draft } = input;
      return create(draft);
    }
    const { operation: _operation, ...update } = input;
    assertLinks(update);
    const saved = notes.update(update);
    changed();
    return saved;
  };
  const create = (draft: NoteDraft) => {
    assertLinks(draft);
    const saved = notes.create(draft);
    changed();
    return saved;
  };
  const preview = (source: DocumentSourceRef): NotesLibraryPreview => {
    if (source.kind === 'pdf') throw new Error('Open this PDF in Library.');
    if (source.kind === 'note') {
      const { title, body } = notes.get(source);
      return documentPreview({ title, body, markdown: true });
    }
    const { title, body, format } = documents.text(source);
    return documentPreview({ title, body, markdown: format === 'md' });
  };
  const deleteDocument = ({ id }: { id: string }, actor: Actor) => {
    moveToTrash(isLegacyDocument(id) ? 'library' : 'document', id, actor);
  };
  return { notes, documents, deleteDocument, library, mutate, create, preview, changed,
    links: ({ query }: { query: string }, actor: Actor['actor']) => [...linkedTasks({ tasks, query, actor }), ...library({ query })] };
}

export type DesktopNotes = ReturnType<typeof createDesktopNotes>;
