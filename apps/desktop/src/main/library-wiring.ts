import { bindMediaEdits } from './library/media-edits.ts';
import { liveRecord } from './trash/service.ts';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createLibrary } from '@difm/library';
import { createLibraryFiles } from '@difm/library/node';
import { createSqliteLibraryRepository } from '@difm/library/sqlite';
import type { protocol as electronProtocol } from 'electron';
import { createPdfLibrary } from './pdf/library.ts';
import { createDesktopSheets } from './sheets-wiring.ts';
import { sqliteClient } from './sqlite-client.ts';
import type { bindWordReader } from './notes/adapters/word.ts';
import { registerLibraryIpc } from './library/ipc.ts';
import { migrateLinkedDocuments } from './library/document-migration.ts';
import { migratePdfLibrary } from './library/pdf-migration.ts';
import { repairSvgItems } from './library/svg-repair.ts';
import { createLibraryPreviews } from './library/previews.ts';
import { createScanService } from './ocr/service.ts';
import type { bindScanVision } from './ocr/vision.ts';
import { bindLibraryVideo } from './library/video-protocol.ts';

export async function startDesktopLibrary({ db, file, userData, changed, readWord, vision }: {
  db: DatabaseSync; file: string; userData: string; changed: () => void; vision: ReturnType<typeof bindScanVision>; readWord?: ReturnType<typeof bindWordReader>;
}) {
  const repository = createSqliteLibraryRepository({ db: sqliteClient({ db, file }), live: liveRecord('library', 'library_items.id') });
  const files = createLibraryFiles({ root: path.join(userData, 'library') });
  const cleanupFailed = () => console.error('[difm] Could not clean up a Library blob.');
  await files.recover({ hasBlob: repository.hasBlob }).catch(cleanupFailed);
  const library = createLibrary({ repository, blobs: files, newId: randomUUID,
    now: () => new Date().toISOString(), changed, cleanupFailed });
  await migratePdfLibrary({ db, library, files });
  await migrateLinkedDocuments({ db, library, files });
  await repairSvgItems({ db, files });
  const sheets = createDesktopSheets({ library, files });
  const scan = createScanService({ db, library, files, sheets, changed, vision });
  return { library, files, readWord, mediaEdits: bindMediaEdits({ db, library, files, changed }), pdf: createPdfLibrary({ library, files }), sheets, scan };
}

export function registerDesktopLibrary({
  protocol, env, platform, ...ports
}: Omit<Parameters<typeof registerLibraryIpc>[0], 'previews' | 'play'> & {
  protocol: Pick<typeof electronProtocol, 'handle'>; env: NodeJS.ProcessEnv; platform: NodeJS.Platform;
}) {
  const { library, files } = ports;
  const previews = createLibraryPreviews({ files, env, platform });
  registerLibraryIpc({ ...ports, previews, play: bindLibraryVideo({ protocol, library, files, token: randomUUID() }) });
  return { close: async () => { previews.close(); await ports.scan.close(); await library.close(); } };
}

export type DesktopLibrary = Awaited<ReturnType<typeof startDesktopLibrary>>;
