import { liveRecord } from '../trash/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { Notes } from '@difm/notes';
import type { LibraryEntry, LibraryPreview } from '../../contracts/notes.ts';
import type { PdfLibrary } from '../pdf/library.ts';
import type { ImportedDocument } from './adapters/file-import.ts';

type DocumentRow = { id: string; title: string; format: string; image: number };
const previewLimit = 120_000;
const metadata = 'id, title, format, bytes IS NOT NULL AS image';
const mime = new Map(Object.entries({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }));

function documentEntry({ row }: { row: DocumentRow }): LibraryEntry {
  return { ...row, kind: 'document', image: Boolean(row.image) };
}

export function createDocuments({ db, newId }: { db: DatabaseSync; newId: () => string }) {
  const live = liveRecord('document', 'desktop_library_documents.id') + ' AND ' + liveRecord('library', 'desktop_library_documents.id');
  const insert = db.prepare('INSERT INTO desktop_library_documents (id,title,format,body,bytes) VALUES (?,?,?,?,?)');
  const list = db.prepare(`SELECT ${metadata} FROM desktop_library_documents WHERE ${live} AND instr(lower(title), lower(?))>0 ORDER BY rowid DESC LIMIT 100`);
  const select = db.prepare(`SELECT ${metadata} FROM desktop_library_documents WHERE id=? AND ${live}`);
  const text = db.prepare(`SELECT title, format, body FROM desktop_library_documents WHERE id=? AND body IS NOT NULL AND ${live}`);
  const image = db.prepare(`SELECT format, bytes FROM desktop_library_documents WHERE id=? AND bytes IS NOT NULL AND ${live}`);
  return {
    list: ({ query }: { query: string }) => (list.all(query) as DocumentRow[]).map((row) => documentEntry({ row })),
    get: ({ id }: { id: string }) => {
      const row = select.get(id) as DocumentRow | undefined;
      if (row) return documentEntry({ row });
    },
    text: ({ id }: { id: string }) => {
      const row = text.get(id) as { title: string; format: string; body: string } | undefined;
      if (!row) throw new Error('This Library item has no readable document text.');
      return row;
    },
    image: ({ id }: { id: string }) => {
      const row = image.get(id) as { format: string; bytes: Uint8Array } | undefined;
      if (!row) throw new Error('This Library image is unavailable.');
      return `data:${mime.get(row.format)};base64,${Buffer.from(row.bytes).toString('base64')}`;
    },
    add: ({ document }: { document: ImportedDocument }): LibraryEntry => {
      const { title, format } = document;
      const id = newId();
      insert.run(id, title, format, 'text' in document ? document.text : null, 'bytes' in document ? document.bytes : null);
      return { id, title, format, kind: 'document', image: 'bytes' in document };
    },
  };
}

export type Documents = ReturnType<typeof createDocuments>;

export function listLibrary({ documents, pdfs, notes, query }: { documents: Documents; pdfs: PdfLibrary; notes: Notes; query: string }): LibraryEntry[] {
  const pdfEntries = pdfs.list().filter(({ name }) => name.toLowerCase().includes(query.toLowerCase())).slice(0, 100)
    .map(({ id, name, status }): LibraryEntry => ({ id, title: name, kind: 'pdf', format: 'PDF', image: false, shared: status === 'shared' }));
  const noteEntries = notes.find({ query }).notes
    .map(({ id, title }): LibraryEntry => ({ id, title, kind: 'note', format: 'Note', image: false }));
  return [...documents.list({ query }), ...pdfEntries, ...noteEntries];
}

export function documentPreview({ title, body, markdown }: { title: string; body: string; markdown: boolean }): LibraryPreview {
  return { title, markdown, text: body.slice(0, previewLimit), truncated: body.length > previewLimit };
}
