import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createLibrary, type ReadWord, type ScanVision } from '@difm/library-media';
import { bindMediaEdits, createLibraryFiles, createSqliteLibraryRepository, migrateLinkedDocuments, migratePdfLibrary,
  createScanService, imageProcessor, repairSvgItems, noFileExcerpt, type ReadFileExcerpt } from '@difm/library-media/adapters';
import { openPdfRaster } from '@jini-ai/office/pdf/pdfjs-node';
import { pdfDraftSource, pdfMime } from '@jini-ai/office/pdf/signing';
import { writeSheetRows } from '@difm/sheets/node';
import { createLocalFsObjectStore } from '@jini-ai/platform/object-store';
import { bindDocumentLibrary, createDesktopSheets } from './sheet-library.ts';
import { limitPdfFiles, maxPdfFileBytes } from '@difm/documents';
import { createPdfLibrary } from '@jini-ai/office/pdf/signing';
import { sqliteClient, sqliteTransaction } from '../../sqlite-client.ts';
import { liveRecord } from './admin-storage.ts';

export async function startDesktopLibrary({ db, file, userData, changed, readWord, readExcerpt = async () => noFileExcerpt('Document extraction is unavailable in this host.'), vision, report }: {
  db: DatabaseSync; file: string; userData: string; changed: () => void; vision: ScanVision; readExcerpt?: ReadFileExcerpt;
  report?: (input: { operation: string; error: unknown }) => void; readWord?: (input: { bytes: Buffer; format: string }) => Promise<string>;
}) {
  const repository = createSqliteLibraryRepository({ db: sqliteClient({ db, file }), live: liveRecord('library', 'library_items.id') });
  const root = path.join(userData, 'library');
  const store = createLocalFsObjectStore({ rootDir: root });
  const write = await store.resolveStagedWriter?.({});
  if (!write) throw new Error('The local library object store must support staged writes.');
  const files = createLibraryFiles({ root, store, write });
  const cleanupFailed = () => console.error('[difm] Could not clean up a Library blob.');
  await files.recover({ hasBlob: repository.hasBlob }).catch(cleanupFailed);
  const library = createLibrary({ repository, blobs: files, newId: randomUUID,
    now: () => new Date().toISOString(), changed, cleanupFailed });
  await migratePdfLibrary({ db, library, files, pdf: { maxBytes: maxPdfFileBytes, draftSource: pdfDraftSource, mime: pdfMime } });
  await migrateLinkedDocuments({ db, library, files, live: `${liveRecord('document', 'd.id')} AND ${liveRecord('library', 'd.id')}` });
  await repairSvgItems({ db, files, onFailure: (error) => {
    if (report) report({ operation: 'library.repair-svg', error });
    else console.error('[difm] Could not check a Library SVG.', error instanceof Error ? error.name : undefined);
  } });
  const sheets = createDesktopSheets({ library, files });
  const scan = createScanService({ db, library, files, changed, vision, openPdfRaster, images: imageProcessor, transaction: (work) => sqliteTransaction({ db, work }),
    saveSheet: async ({ columns, rows, ...input }) => sheets.saveFile({ ...input, bytes: await writeSheetRows({ columns, rows }) }) });
  const read: ReadWord | undefined = readWord && ((input) => readWord({ ...input, bytes: Buffer.from(input.bytes) }));
  return { library, files, images: imageProcessor, readWord: read, readExcerpt, mediaEdits: bindMediaEdits({ db, library, files, changed, images: imageProcessor }), pdf: createPdfLibrary({ library: limitPdfFiles(bindDocumentLibrary({ library, files })) }), sheets, scan };
}

export type DesktopLibrary = Awaited<ReturnType<typeof startDesktopLibrary>>;
