import { liveRecord, type TrashService } from './trash/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { PdfApi } from '@difm/pdf';
import { createNotes, createSqliteNotesStorage, migrateStickies, notesSchemaV1 } from '@difm/notes';
import type { BrowserWindow, Dialog } from 'electron';
import { actionItemsPluginId, type SourceRef } from '../contracts/notes.ts';
import { actionItemsSchemaV1, migrateActionItemKinds } from './action-items/migration.ts';
import { createActionReview } from './action-items/review-store.ts';
import { bindActionSources, mayReadActionSource, type ScopeLookup } from './action-items/source.ts';
import { buildActionTools } from './action-items/tools.ts';
import { bindWeeklyTasks } from './action-items/weekly.ts';
import { createDocuments } from './notes/documents.ts';
import { bindDocumentImport } from './notes/adapters/file-import.ts';
import type { WordProcess } from './notes/adapters/word.ts';
import { registerNotesIpc } from './notes/ipc.ts';
import { documentLibrarySchemaV1 } from './notes/migration.ts';
import { createDesktopNotes } from './notes/service.ts';
import { buildNotesTools } from './notes/tools.ts';
import type { DesktopLibrary } from './library-wiring.ts';
import type { PdfLibrary } from './pdf/library.ts';
import type { PluginPackages } from './plugins/packages.ts';
import { sqliteClient, sqliteTransaction } from './sqlite-client.ts';
import type { TaskService } from './tasks/service.ts';

import { createStickies } from './stickies/service.ts';

type Ports = {
  stickyDesktop?: boolean;
  trash: TrashService; db: DatabaseSync; file: string; library?: DesktopLibrary; pdf: { api: PdfApi; library: PdfLibrary }; packages: PluginPackages;
  tasks: TaskService; dialog: Pick<Dialog, 'showOpenDialog'>; word: WordProcess; window: () => BrowserWindow | undefined;
  now: () => number; newId: () => string; changed: () => void;
};

export function wireDesktopNotes({ db, file, library, pdf, packages, tasks, dialog, word, window, now, newId, changed, trash, stickyDesktop = false }: Ports) {
  const { api, library: pdfs } = pdf;
  const transaction = ({ work }: { work: () => void }) => db.isTransaction ? work() : sqliteTransaction({ db, work });
  transaction({ work: () => {
    db.exec(notesSchemaV1 + documentLibrarySchemaV1 + actionItemsSchemaV1);
    migrateActionItemKinds(db);
    migrateStickies(db);
  } });
  const notes = createNotes({ storage: createSqliteNotesStorage({ db: sqliteClient({ db, file }), transaction, live: (id) => liveRecord('note', id) }), now, newId });
  const stickies = createStickies({ db, file, notes, tasks, changed, trash, desktopAvailable: stickyDesktop });
  const documents = createDocuments({ db, newId });
  const service = createDesktopNotes({ notes, documents, pdfs, tasks, changed, trash, stickies, library: library?.library });
  const review = createActionReview({ db, tasks, newId, changed, trash });
  const read = bindActionSources({ notes, documents, pdfs, api, library });
  const importDocument = bindDocumentImport({ dialog, window, word });
  const enabled = () => packages.enabled({ id: actionItemsPluginId }) && packages.get({ id: actionItemsPluginId }).bundled === true;
  const weekly = bindWeeklyTasks({ db, now, review });
  return {
    service,
    stickies,
    notes,
    actionItems: { review, enabled },
    buildTools: ({ scopeOf }: { scopeOf: ScopeLookup }) => [
      ...buildNotesTools({ service }),
      ...buildActionTools({ read, review, enabled, weekly, scopeOf,
        allowed: (input: { runId: string; source: SourceRef }) => enabled() && mayReadActionSource({ ...input, scopeOf, pdfs, library: library?.library }) }),
    ],
    registerIpc: (ports: Pick<Parameters<typeof registerNotesIpc>[0], 'ipcMain' | 'assertSender' | 'registry' | 'navigate'>) =>
      registerNotesIpc({ ...ports, service, review, enabled, importDocument }),
  };
}

export type DesktopNotesWiring = ReturnType<typeof wireDesktopNotes>;
