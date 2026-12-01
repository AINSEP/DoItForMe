import type { DatabaseSync } from 'node:sqlite';
import type { PdfLibraryEntry } from '../../contracts/pdf.ts';

export type PdfLibraryFile = PdfLibraryEntry & { bytes: Uint8Array };
export const maxPdfFileBytes = 64 * 1024 * 1024;
type NewFile = Pick<PdfLibraryFile, 'name' | 'bytes'>;

function checkSize({ bytes }: Pick<NewFile, 'bytes'>) {
  if (bytes.byteLength > maxPdfFileBytes) throw new Error('PDF library files can be up to 64 MB.');
}

export function createPdfLibrary({ db, newId, changed }: { db: DatabaseSync; newId: () => string; changed: () => void }) {
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_pdf_library (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('local', 'shared', 'draft')),
    bytes BLOB NOT NULL
  ) STRICT`);
  const list = db.prepare('SELECT id, name, status FROM desktop_pdf_library ORDER BY rowid DESC');
  const read = db.prepare('SELECT id, name, status, bytes FROM desktop_pdf_library WHERE id = ?');
  const status = db.prepare('SELECT status FROM desktop_pdf_library WHERE id = ?');
  const share = db.prepare('UPDATE desktop_pdf_library SET status = ? WHERE id = ?');
  const insert = db.prepare('INSERT INTO desktop_pdf_library (id, name, status, bytes) VALUES (?, ?, ?, ?)');
  return {
    list: () => list.all() as unknown as PdfLibraryEntry[],
    read: ({ id }: { id: string }) => read.get(id) as PdfLibraryFile | undefined,
    share: ({ id, shared }: { id: string; shared: boolean }) => {
      if (!share.run(shared ? 'shared' : 'local', id).changes) throw new Error('PDF library item is unavailable.');
      changed();
    },
    isShared: ({ id }: { id: string }) => status.get(id)?.status === 'shared',
    add: ({ files, status }: { files: readonly NewFile[]; status: 'local' | 'draft' }) => {
      if (!files.length) return [];
      const entries = files.map(({ name, bytes }) => {
        checkSize({ bytes });
        return { id: newId(), name, status, bytes };
      });
      db.exec('BEGIN');
      try {
        for (const { id, name, status, bytes } of entries) insert.run(id, name, status, bytes);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      changed();
      return entries.map(({ id, name, status }) => ({ id, name, status }));
    },
  };
}

export type PdfLibrary = ReturnType<typeof createPdfLibrary>;
