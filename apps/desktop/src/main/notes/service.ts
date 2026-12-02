import type { Notes, NoteDraft, NoteLink } from '@difm/notes';
import type { DocumentSourceRef, LibraryPreview, LinkOption, NotesMutation } from '../../contracts/notes.ts';
import type { PdfLibrary } from '../pdf/library.ts';
import type { TaskService } from '../tasks/service.ts';
import { documentPreview, listLibrary, type Documents } from './documents.ts';

type Ports = { notes: Notes; documents: Documents; pdfs: PdfLibrary; tasks: TaskService; changed: () => void };

function assertLink({ link, notes, documents, pdfs, tasks }: Omit<Ports, 'changed'> & { link: NoteLink }) {
  switch (link.kind) {
    case 'note': notes.get(link); return;
    case 'task': tasks.detail(link); return;
    case 'document': if (documents.get(link)) return; break;
    case 'pdf': if (pdfs.list().some(({ id }) => id === link.id)) return; break;
  }
  throw new Error('A linked Library item is unavailable.');
}

function linkedTasks({ tasks, query }: { tasks: TaskService; query: string }): LinkOption[] {
  return tasks.list({}).filter(({ title }) => title.toLowerCase().includes(query.toLowerCase())).slice(0, 100)
    .map(({ id, title }) => ({ id, title, kind: 'task' }));
}

export function createDesktopNotes({ notes, documents, pdfs, tasks, changed }: Ports) {
  const library = ({ query }: { query: string }) => listLibrary({ notes, documents, pdfs, query });
  const assertLinks = ({ links }: Pick<NoteDraft, 'links'>) => {
    for (const link of links) assertLink({ link, notes, documents, pdfs, tasks });
  };
  const mutate = (input: NotesMutation) => {
    if (input.operation === 'remove') {
      notes.remove(input);
      changed();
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
  const preview = (source: DocumentSourceRef): LibraryPreview => {
    if (source.kind === 'pdf') throw new Error('Open this PDF in Library.');
    if (source.kind === 'note') {
      const { title, body } = notes.get(source);
      return documentPreview({ title, body, markdown: true });
    }
    const { title, body, format } = documents.text(source);
    return documentPreview({ title, body, markdown: format === 'md' });
  };
  return { notes, documents, library, mutate, create, preview, changed,
    links: ({ query }: { query: string }) => [...linkedTasks({ tasks, query }), ...library({ query })] };
}

export type DesktopNotes = ReturnType<typeof createDesktopNotes>;
