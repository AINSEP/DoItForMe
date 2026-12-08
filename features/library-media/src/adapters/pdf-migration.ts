import type { DatabaseSync } from 'node:sqlite';
import type { Library } from '../core/index.js';
import type { LibraryFileStore } from '../core/index.js';

type LegacyRow = { id: string; name: string; status: 'local' | 'shared' | 'draft'; bytes: Uint8Array };

export async function migratePdfLibrary({ db, library, files, pdf }: { db: DatabaseSync; library: Library; files: LibraryFileStore; pdf: { maxBytes: number; draftSource: string; mime: string } }) {
  const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'desktop_pdf_library'").get();
  if (!table) return;
  const first = db.prepare('SELECT id, name, status, bytes FROM desktop_pdf_library ORDER BY rowid LIMIT 1');
  const remove = db.prepare('DELETE FROM desktop_pdf_library WHERE id = ?');
  for (;;) {
    const row = first.get() as LegacyRow | undefined;
    if (!row) break;
    if (!library.get(row)) {
      await library.save({
        id: row.id, name: row.name, source: row.status === 'draft' ? pdf.draftSource : 'legacy-pdf', shared: row.status === 'shared',
        stage: async ({ name }) => {
          const staged = await files.stageBytes({ name, bytes: row.bytes, limit: pdf.maxBytes });
          // The former PDF viewer allowed any selected file, including unreadable PDFs.
          return { ...staged, info: { ...staged.info, mime: pdf.mime, kind: 'document' } };
        },
      });
    }
    remove.run(row.id);
  }
  db.exec('DROP TABLE desktop_pdf_library');
}
