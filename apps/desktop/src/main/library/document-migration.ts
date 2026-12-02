import type { DatabaseSync } from 'node:sqlite';
import type { Library } from '@difm/library';
import { liveRecord } from '../trash/service.ts';
import { legacyDocumentSource } from '../../contracts/library.ts';
import type { LibraryFileStore } from './files.ts';

type LegacyDocument = { id: string; title: string; format: string; body: string | null; bytes: Uint8Array | null };

export async function migrateLinkedDocuments({ db, library, files }: { db: DatabaseSync; library: Library; files: LibraryFileStore }) {
  const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'desktop_library_documents' AND type = 'table'").get();
  if (!table) return;
  // The original rows still resolve saved Notes links and DOC references.
  db.exec('CREATE TABLE IF NOT EXISTS desktop_library_document_migrations (id TEXT PRIMARY KEY) STRICT');
  const first = db.prepare(`SELECT d.* FROM desktop_library_documents d
    WHERE ${liveRecord('document', 'd.id')} AND ${liveRecord('library', 'd.id')}
    AND NOT EXISTS (SELECT 1 FROM desktop_library_document_migrations m WHERE m.id = d.id)
    ORDER BY d.rowid LIMIT 1`);
  const mark = db.prepare('INSERT INTO desktop_library_document_migrations (id) VALUES (?)');
  for (;;) {
    const row = first.get() as LegacyDocument | undefined;
    if (!row) return;
    if (!library.get(row)) {
      const name = row.format === 'doc' || row.format === 'docx' ? `${row.title}.txt` : row.title;
      const bytes = row.bytes ?? Buffer.from(row.body ?? '');
      await library.save({
        id: row.id, name, source: legacyDocumentSource, stage: ({ name }) => files.stageBytes({ name, bytes }),
      });
    }
    mark.run(row.id);
  }
}
