import { liveRecord, type TrashService } from './trash/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { PdfApi } from '@difm/pdf';
import { createNotes, createSqliteNotesStorage, notesSchemaV1 } from '@difm/notes';
import type { BrowserWindow, Dialog } from 'electron';
import { actionItemsPluginId, type SourceRef } from '../contracts/notes.ts';
import { actionItemsSchemaV1, migrateActionItemKinds } from './action-items/migration.ts';
import { buildActionReviewTools } from './action-items/review-tools.ts';
import type { bindDesktopConfirmation } from './external-mcp-confirmation.ts';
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

type Ports = {
  trash: TrashService; db: DatabaseSync; file: string; library?: DesktopLibrary; pdf: { api: PdfApi; library: PdfLibrary }; packages: PluginPackages;
  tasks: TaskService; dialog: Pick<Dialog, 'showOpenDialog'>; word: WordProcess; window: () => BrowserWindow | undefined;
  now: () => number; newId: () => string; changed: () => void; confirm?: ReturnType<typeof bindDesktopConfirmation>;
};

export function wireDesktopNotes({ db, file, library, pdf, packages, tasks, dialog, word, window, now, newId, changed, confirm, trash }: Ports) {
  const { api, library: pdfs } = pdf;
  const transaction = ({ work }: { work: () => void }) => db.isTransaction ? work() : sqliteTransaction({ db, work });
  transaction({ work: () => {
    db.exec(notesSchemaV1 + documentLibrarySchemaV1 + actionItemsSchemaV1);
    migrateActionItemKinds(db);
  } });
  const notes = createNotes({ storage: createSqliteNotesStorage({ db: sqliteClient({ db, file }), transaction, live: (id) => liveRecord('note', id) }), now, newId });
  const documents = createDocuments({ db, newId });
  const service = createDesktopNotes({ notes, documents, pdfs, tasks, changed, trash, library: library?.library });
  const review = createActionReview({ db, tasks, newId, changed, trash });
  const read = bindActionSources({ notes, documents, pdfs, api, library });
  const importDocument = bindDocumentImport({ dialog, window, word });
  const enabled = () => packages.enabled({ id: actionItemsPluginId }) && packages.get({ id: actionItemsPluginId }).bundled === true;
  const weekly = bindWeeklyTasks({ db, now, review });
  return {
    service,
    notes,
    buildTools: ({ scopeOf }: { scopeOf: ScopeLookup }) => [
      ...buildNotesTools({ service }),
      ...(confirm ? buildActionReviewTools({ review, confirm, scopeOf }) : []),
      ...buildActionTools({ read, review, enabled, weekly, scopeOf,
        allowed: (input: { runId: string; source: SourceRef }) => enabled() && mayReadActionSource({ ...input, scopeOf, pdfs, library: library?.library }) }),
    ],
    registerIpc: (ports: Pick<Parameters<typeof registerNotesIpc>[0], 'ipcMain' | 'assertSender' | 'registry' | 'navigate'>) =>
      registerNotesIpc({ ...ports, service, review, tasks, importDocument }),
  };
}

export type DesktopNotesWiring = ReturnType<typeof wireDesktopNotes>;
