import type { DatabaseSync } from 'node:sqlite';
import { createFileFolders, migrateFiles, type FileFolderTrash } from '@difm/library-media/adapters';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient, sqliteTransaction } from '../../sqlite-client.ts';
import { liveRecord, type TrashService } from '../../trash/service.ts';
import { registerTrashTable } from '../../trash/sql.ts';

export function prepareDesktopFilesStorage({ db, file }: { db: DatabaseSync; file: string }) {
  return migrateFiles({ db, kernel: sqliteKernel({ source: sqliteClient({ db, file }) }) });
}

export function desktopFilesTransaction(db: DatabaseSync) {
  return (work: () => void) => sqliteTransaction({ db, work });
}

export function desktopFolderTrash(db: DatabaseSync, trash: TrashService): FileFolderTrash {
  return {
    move: trash.move, visibleSql: liveRecord('fileFolder', 'file_folders.id'),
    register: (options) => registerTrashTable(trash, 'fileFolder', db, 'file_folders', {
      ...options, title: 'name', kind: "'Folder'",
    }),
  };
}

/** Demo/profile bootstrap uses the same public folder store once the schema is ready. */
export async function openDesktopFileFolders({ db, file, trash, changed }: {
  db: DatabaseSync; file: string; trash: TrashService; changed: () => void;
}) {
  await prepareDesktopFilesStorage({ db, file });
  return createFileFolders({ db, changed, transaction: desktopFilesTransaction(db), trash: desktopFolderTrash(db, trash) });
}
