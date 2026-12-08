import { bindHostWordReader } from './notes-word.ts';
import { liveRecord, type TrashService } from '../../trash/service.ts';
import { legacyDocumentSource, type NoteLink, type OfficeNotesReader } from '@difm/contracts';
import { visibleItem } from '@difm/library-media/tools';
import { createStickies, type WordProcess } from '@difm/notes-office';
import { bindDocumentImport, createSqliteStickies, openNotesOffice } from '@difm/notes-office/adapters';
import { buildNotesTools, notesCatalog, stickyCommands } from '@difm/notes-office/tools';
import { workspaceFileGrants } from '../../workspace-files.ts';
import { chatRun } from '../../commands/scoped.ts';
import { moveToTrashReview } from '../../trash/ipc.ts';
import type { CommandCaller, DesktopRegistry } from '../../commands/service.ts';
import { registerReviewActions } from '../../action-items/renderer-commands.ts';
import { mountNotesOffice } from '../transport/notes-office.ts';
import { createCheckedIpc } from '../transport/handle-ipc.ts';
import type { Diagnostics } from '../diagnostics/index.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { PdfApi } from '@difm/pdf';
import type { BrowserWindow, Dialog } from 'electron';
import { actionItemsPluginId, type SourceRef } from '../../../contracts/notes.ts';
import { actionItemsSchemaV1, migrateActionItemKinds } from '../../action-items/migration.ts';
import { createActionReview } from '../../action-items/review-store.ts';
import { bindActionSources, mayReadActionSource, type ScopeLookup } from '../../action-items/source.ts';
import { buildActionTools } from '../../action-items/tools.ts';
import { bindWeeklyTasks } from '../../action-items/weekly.ts';
import type { DesktopLibrary } from './library-resources.ts';
import type { PdfLibrary } from '../../pdf/library.ts';
import type { PluginPackages } from '../../plugins/packages.ts';
import { sqliteClient, sqliteTransaction } from '../../sqlite-client.ts';
import type { TaskService } from '../../tasks/service.ts';

type Ports = {
  stickyDesktop?: boolean;
  trash: TrashService; db: DatabaseSync; file: string; library?: DesktopLibrary; pdf: { api: PdfApi; library: PdfLibrary }; packages: PluginPackages;
  tasks: TaskService; dialog: Pick<Dialog, 'showOpenDialog'>; word: WordProcess; window: () => BrowserWindow | undefined;
  now: () => number; newId: () => string; changed: () => void; report?: Diagnostics['record'];
};

export function wireDesktopNotes({ db, file, library, pdf, packages, tasks, dialog, word, window, now, newId, changed, trash, report, stickyDesktop = false }: Ports) {
  const { api, library: pdfs } = pdf;
  const transaction = ({ work }: { work: () => void }) => db.isTransaction ? work() : sqliteTransaction({ db, work });
  const service = openNotesOffice({ db, client: sqliteClient({ db, file }), transaction, now, newId, changed, tasks, pdfs,
    liveNote: (id) => liveRecord('note', id),
    liveDocument: liveRecord('document', 'desktop_library_documents.id') + ' AND ' + liveRecord('library', 'desktop_library_documents.id'),
    moveToTrash: (kind, id, caller) => { trash.move(kind, [id], caller); },
    isLegacyDocument: (id) => library?.library.get({ id })?.source === legacyDocumentSource });
  transaction({ work: () => {
    db.exec(actionItemsSchemaV1);
    migrateActionItemKinds(db);
  } });
  const { notes, documents } = service;
  const stickies = createStickies({ storage: createSqliteStickies({ db: sqliteClient({ db, file }), live: (id) => liveRecord('note', id) }),
    transaction, notes, createTask: tasks.create, changed, desktopAvailable: stickyDesktop,
    moveToTrash: (id, caller) => { trash.move('note', [id], caller); } });
  const isSticky = (id: string) => Boolean(stickies.find(id));
  const references: OfficeNotesReader = { get: notes.get, find: notes.find };
  const review = createActionReview({ db, tasks, newId, changed, trash });
  const read = bindActionSources({ notes, documents, pdfs, api, library });
  const importDocument = bindNotesPicker({ dialog, window, word });
  const enabled = () => packages.enabled({ id: actionItemsPluginId }) && packages.get({ id: actionItemsPluginId }).bundled === true;
  const weekly = bindWeeklyTasks({ db, now, review });
  return {
    service,
    notes: references,
    stickies,
    actionItems: { review, enabled },
    buildTools: ({ scopeOf }: { scopeOf: ScopeLookup }) => [
      ...buildNotesTools<CommandCaller>({ service, isSticky, requireChat: chatRun }),
      ...buildActionTools({ read, review, enabled, weekly, scopeOf,
        allowed: (input: { runId: string; source: SourceRef }) => enabled() && mayReadActionSource({ ...input, scopeOf, pdfs, library: library?.library, report }) }),
    ],
    registerIpc: (ipc: Mount) => mountCatalog(ipc, { service, stickies, isSticky, review, enabled, importDocument, canReadLink: noteLinkAccess({ tasks, pdfs, library, report }) }),
  };
}

type Mount = Parameters<typeof createCheckedIpc>[0] & { registry: DesktopRegistry; navigate: (page: string) => void };

function mountCatalog({ registry, navigate, ...ipc }: Mount, { service, stickies, isSticky, review, enabled, importDocument, canReadLink }: {
  stickies: ReturnType<typeof createStickies>; isSticky: (id: string) => boolean;
  service: ReturnType<typeof openNotesOffice>; review: ReturnType<typeof createActionReview>; enabled: () => boolean;
  importDocument: ReturnType<typeof bindNotesPicker>; canReadLink: ReturnType<typeof noteLinkAccess>;
}) {
  for (const item of notesCatalog({ service, isSticky, canReadLink, importDocument, reviewTrash: (title) => moveToTrashReview('note', title) })) registry.register(item);
  for (const item of stickyCommands<CommandCaller>(stickies)) registry.register(item);
  registerReviewActions({ registry, review, enabled, navigate });
  mountNotesOffice(createCheckedIpc(ipc), registry);
}

function bindNotesPicker({ dialog, window, word }: Pick<Ports, 'dialog' | 'window' | 'word'>) {
  return bindDocumentImport({ extractWord: bindHostWordReader(word), pick: async (extensions) => {
    const owner = window();
    if (!owner) throw new Error('The library window is unavailable.');
    const result = await dialog.showOpenDialog(owner, { title: 'Import into Library', properties: ['openFile'],
      filters: [{ name: 'Documents and images', extensions }] });
    return result.canceled ? undefined : result.filePaths[0];
  } });
}

function noteLinkAccess({ tasks, pdfs, library, report }: Pick<Ports, 'tasks' | 'library' | 'report'> & { pdfs: PdfLibrary }) {
  return ({ kind, id }: NoteLink, caller: CommandCaller) => {
    if (caller.actor === 'user' || kind === 'note') return true;
    try {
      if (kind === 'task') return Boolean(tasks.typeFor({ id, actor: caller.actor }));
      if (kind === 'pdf' && pdfs.isShared({ id })) return true;
      return Boolean(library && visibleItem({ library: library.library, reference: 'LIB:' + id,
        chatId: caller.scope, approved: workspaceFileGrants(caller.chatScope) }));
    } catch (error) {
      report?.({ operation: 'note.link_visibility', error });
      return false;
    }
  };
}

export { createDocuments, createSqliteNotesStorage, documentLibrarySchemaV1, migrateStickies, notesSchemaV1 } from '@difm/notes-office/adapters';
export type DesktopNotesWiring = ReturnType<typeof wireDesktopNotes>;
