import type { DatabaseSync } from 'node:sqlite';
import { legacyDocumentSource } from '@difm/contracts';
import type { Library } from '../core/library.js';

export function bindLibraryTrash({ register, db, library, changed }: {
  db: DatabaseSync; library: Pick<Library, 'cleanUnreferenced'>; changed: () => void;
  register: (input: { title: string; kind: string; changed: () => void; beforePurge: (id: string) => void }) => void;
}) {
  db.exec('CREATE TABLE IF NOT EXISTS trash_library_cleanup (sha256 TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 1) STRICT');
  const queueBlob = db.prepare(`INSERT INTO trash_library_cleanup(sha256) SELECT sha256 FROM library_items WHERE id = ?
    ON CONFLICT(sha256) DO UPDATE SET revision = revision + 1`);
  const deleteLegacy = db.prepare(`DELETE FROM desktop_library_documents WHERE id = ?
    AND EXISTS (SELECT 1 FROM library_items WHERE id = desktop_library_documents.id AND source = ?)`);
  register({
    title: 'name', kind: `CASE
      WHEN mime IN ('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'application/vnd.ms-excel') THEN 'Sheet'
      WHEN mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation' OR lower(name) LIKE '%.ppt' OR lower(name) LIKE '%.odp' THEN 'Slides'
      WHEN kind = 'document' THEN 'Document'
      WHEN kind IN ('image', 'video') OR mime LIKE 'audio/%' THEN 'Media'
      ELSE 'Library file' END`,
    changed, beforePurge: (id) => { queueBlob.run(id); deleteLegacy.run(id, legacyDocumentSource); },
  });
  const pending = db.prepare('SELECT sha256, revision FROM trash_library_cleanup');
  const done = db.prepare('DELETE FROM trash_library_cleanup WHERE sha256 = ? AND revision = ?');
  return async () => {
    const failures: unknown[] = [];
    for (const blob of pending.all() as { sha256: string; revision: number }[]) {
      try {
        await library.cleanUnreferenced(blob);
        done.run(blob.sha256, blob.revision);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Some purged Library files could not be cleaned up.');
  };
}
