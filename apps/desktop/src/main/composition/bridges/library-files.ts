import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import type { Library } from '@difm/library-media';
import { libraryItem, type LibraryFileStore } from '@difm/library-media';
import type { BrowserWindow, dialog as electronDialog } from 'electron';
import type { LibraryImport } from '../../../contracts/library.ts';
import { maxLibraryImportFiles } from '@difm/contracts';
import { CommandRefusal } from '@difm/commands';
import { downloadFailure, type Downloads } from '../../downloads.ts';
import type { TaskService } from './tasks-persistence.ts';

export type LibraryDialogs = {
  downloads?: Downloads;
  getWindow: () => BrowserWindow | undefined;
  dialog: Pick<typeof electronDialog, 'showOpenDialog' | 'showMessageBox' | 'showSaveDialog'>;
};

export { libraryItem, type LibraryFileStore } from '@difm/library-media';

type ImportSource = { name: string; stage: Parameters<Library['save']>[0]['stage'] };

async function importSources({ library, sources, taskId, tasks }: {
  library: Library; sources: ImportSource[]; tasks: TaskService; taskId?: string;
}): Promise<LibraryImport> {
  if (taskId) tasks.typeFor({ id: taskId, actor: 'user' });
  const link = taskId ? { kind: 'task' as const, targetId: taskId } : undefined;
  const result: LibraryImport = { imported: 0, failed: [], ids: [] };
  for (const { name, stage } of sources) {
    try {
      const item = await library.save({
        name, source: 'import', link, stage,
        validate: () => { if (taskId) tasks.typeFor({ id: taskId, actor: 'user' }); },
      });
      result.imported++;
      result.ids?.push(item.id);
    } catch (error) {
      const message = error instanceof CommandRefusal || (error instanceof Error && /^(Choose a regular file|Files can be up to)/u.test(error.message))
        ? error.message : 'Could not import this file.';
      result.failed.push({ name, message });
    }
  }
  return result;
}

/** The same import as a chosen file, from the exact bytes that the receipt check read. */
function receiptImports({ library, files, tasks, downloads }: {
  library: Library; files: LibraryFileStore; tasks: TaskService; downloads: Downloads;
}) {
  return {
    describe: (id: string) => downloads.receipts().require(id),
    import: (ids: string[]) => importSources({ library, tasks, sources: ids.map((id) => ({
      name: downloads.receipts().require(id).name,
      stage: async ({ name }) => files.stageBytes({ name, bytes: (await downloads.receipts().load({ id })).bytes }),
    })) }),
  };
}

export function bindLibraryFileActions({ library, files, tasks, dialog, getWindow, downloads }: LibraryDialogs & {
  library: Library; files: LibraryFileStore; tasks: TaskService;
}) {
  const drop = ({ filePaths, taskId }: { filePaths: string[]; taskId?: string }) => importSources({ library, tasks, taskId,
    sources: filePaths.map((filePath) => ({ name: path.basename(filePath), stage: ({ name }) => files.stageFile({ name, filePath }) })) });
  return {
    drop,
    ...(downloads ? { downloadReceipts: receiptImports({ library, files, tasks, downloads }) } : {}),
    pick: async ({ taskId }: { taskId?: string }) => {
      const window = getWindow();
      if (!window) return { imported: 0, failed: [] };
      const { filePaths } = await dialog.showOpenDialog(window, { title: 'Import files', properties: ['openFile', 'multiSelections'] });
      if (filePaths.length > maxLibraryImportFiles) throw new Error('Import up to 40 files at a time.');
      return drop({ filePaths, taskId });
    },
    export: async ({ id, automatic }: { id: string; automatic?: boolean }) => {
      const item = libraryItem({ library, id });
      const write = (file: string) => copyFile(files.blobPath(item), file, constants.COPYFILE_EXCL);
      if (automatic) {
        if (!downloads) throw new CommandRefusal('INPUT', 'Open the desktop app to download this file directly from chat.');
        await downloads.save({ name: item.name, write });
        return true;
      }
      const window = getWindow();
      if (!window) return false;
      const { canceled, filePath } = await dialog.showSaveDialog(window, { title: 'Save a copy', defaultPath: downloads?.defaultPath(item.name) ?? item.name });
      if (canceled || !filePath) return false;
      try { await write(filePath); }
      catch (error) { throw downloadFailure(error); }
      downloads?.completed(filePath);
      return true;
    },
  };
}
