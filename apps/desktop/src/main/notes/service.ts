import { workspaceFileGrants } from '../workspace-files.ts';
import { legacyDocumentSource } from '../../contracts/library.ts';
import type { Library } from '@difm/library';
import type { TrashActor } from '../../contracts/trash.ts';
import type { TrashService } from '../trash/service.ts';
import type { Notes, NoteDraft, NoteLink } from '@difm/notes';
import type { DocumentSourceRef, LibraryPreview, LinkOption, NotesMutation } from '../../contracts/notes.ts';
import type { PdfLibrary } from '../pdf/library.ts';
import type { TaskService } from '../tasks/service.ts';
import { documentPreview, listLibrary, type Documents } from './documents.ts';
import { visibleItem } from '../library/tools.ts';
import type { Stickies } from '../stickies/service.ts';
import type { CommandCaller } from '../commands/service.ts';

type Ports = { trash: TrashService; notes: Notes; documents: Documents; pdfs: PdfLibrary; tasks: TaskService; changed: () => void };

function assertLink({ link, notes, documents, pdfs, tasks }: Omit<Ports, 'changed' | 'trash'> & { link: NoteLink }) {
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

function linkVisibility({ tasks, pdfs, files }: Pick<Ports, 'tasks' | 'pdfs'> & { files?: Library }) {
  return ({ kind, id }: NoteLink, caller: CommandCaller) => {
    if (caller.actor === 'user' || kind === 'note') return true;
    try {
      if (kind === 'task') return Boolean(tasks.typeFor({ id, actor: caller.actor }));
      if (kind === 'pdf' && pdfs.isShared({ id })) return true;
      return Boolean(files && visibleItem({ library: files, reference: 'LIB:' + id,
        chatId: caller.scope, approved: workspaceFileGrants(caller.chatScope) }));
    } catch { return false; }
  };
}

export function createDesktopNotes({ notes, documents, pdfs, tasks, changed, trash, stickies, library: files }: Ports & { library?: Library; stickies?: Stickies }) {
  const library = ({ query }: { query: string }) => listLibrary({ notes, documents, pdfs, query });
  const assertLinks = ({ links }: Pick<NoteDraft, 'links'>) => {
    for (const link of links) assertLink({ link, notes, documents, pdfs, tasks });
  };
  const mutate = (input: NotesMutation, actor: TrashActor = { actor: 'user' }) => {
    if (input.operation === 'remove') {
      if (notes.get(input).revision !== input.revision) throw new Error('This note changed. Reopen it and try again.');
      trash.move('note', [input.id], actor);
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
  const deleteDocument = ({ id }: { id: string }, actor: TrashActor) => {
    if (files?.get({ id })?.source === legacyDocumentSource) trash.move('library', [id], actor);
    else trash.move('document', [id], actor);
  };
  return { notes, stickies, documents, deleteDocument, library, mutate, create, preview, changed, canReadLink: linkVisibility({ tasks, pdfs, files }),
    links: ({ query }: { query: string }) => [...linkedTasks({ tasks, query }), ...library({ query })] };
}

export type DesktopNotes = ReturnType<typeof createDesktopNotes>;
