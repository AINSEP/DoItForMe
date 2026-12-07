import type { DatabaseSync } from 'node:sqlite';
import type { SqliteClient } from '@jini-ai/core/contracts/storage';
import { createNotes, createDesktopNotes, type DesktopNotes, type NotesServicePorts } from '../core/index.js';
import { createSqliteNotesStorage } from './sqlite.js';
import { createDocuments } from './documents.js';
import { documentLibrarySchemaV1 } from './documents-migration.js';
import { migrateStickies, notesSchemaV1 } from './notes-migration.js';

type Ports = Omit<NotesServicePorts, 'notes' | 'documents'> & {
  db: DatabaseSync; client: Pick<SqliteClient, 'prepare'>;
  transaction: (input: { work: () => void }) => void;
  now: () => number; newId: () => string; liveNote: (id: string) => string; liveDocument: string;
};

export function openNotesOffice({ db, client, transaction, now, newId, liveNote, liveDocument, ...ports }: Ports): DesktopNotes {
  transaction({ work: () => {
    db.exec(notesSchemaV1 + documentLibrarySchemaV1);
    migrateStickies(db);
  } });
  const notes = createNotes({ storage: createSqliteNotesStorage({ db: client, transaction, live: liveNote }), now, newId });
  const documents = createDocuments({ db, newId, live: liveDocument });
  return createDesktopNotes({ ...ports, notes, documents });
}
