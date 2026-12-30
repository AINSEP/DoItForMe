import type { DatabaseSync } from 'node:sqlite';
import type { SqliteClient } from '@jini-ai/core/contracts/storage';
import { createDesktopNotes, type DesktopNotes, type NotesServicePorts } from '../core/index.js';
import { createSqliteNotesStorage, migrateStickies, notesSchemaV1 } from '@jini-ai/office/notes/sqlite';
import { createDocuments } from './documents.js';
import { createLimitedNotes } from './jini-notes.js';
import { documentLibrarySchemaV1 } from './documents-migration.js';

type Ports = Omit<NotesServicePorts, 'notes' | 'documents'> & {
  db: DatabaseSync; client: Pick<SqliteClient, 'prepare' | 'exec'>;
  transaction: (input: { work: () => void }) => void;
  now: () => number; newId: () => string; liveNote: (id: string) => string; liveDocument: string;
};

export function openNotesOffice({ db, client, transaction, now, newId, liveNote, liveDocument, ...ports }: Ports): DesktopNotes {
  transaction({ work: () => {
    db.exec(notesSchemaV1 + documentLibrarySchemaV1);
    migrateStickies(client);
  } });
  const notes = createLimitedNotes({ storage: createSqliteNotesStorage({ db: client, transaction, live: liveNote }), now, newId });
  const documents = createDocuments({ db, newId, live: liveDocument });
  return createDesktopNotes({ ...ports, notes, documents });
}
