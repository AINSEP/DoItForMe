import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import type { Library } from '@difm/library-media';
import { libraryItem, type LibraryFileStore } from '@difm/library-media';
import type { BrowserWindow, dialog as electronDialog } from 'electron';
import type { LibraryImport } from '../../../contracts/library.ts';
import { CommandRefusal } from '@difm/commands';
import { downloadFailure, type Downloads } from '../../downloads.ts';
import type { TaskService } from './tasks-persistence.ts';

export type LibraryDialogs = {
  downloads?: Downloads;
  getWindow: () => BrowserWindow | undefined;
  dialog: Pick<typeof electronDialog, 'showOpenDialog' | 'showMessageBox' | 'showSaveDialog'>;
};

export { libraryItem, type LibraryFileStore } from '@difm/library-media';

async function importPaths({ library, files, filePaths, taskId, tasks }: {
  library: Library; files: LibraryFileStore; filePaths: string[]; tasks: TaskService; taskId?: string;
}): Promise<LibraryImport> {
  if (taskId) tasks.typeFor({ id: taskId, actor: 'user' });
  const link = taskId ? { kind: 'task' as const, targetId: taskId } : undefined;
  const result: LibraryImport = { imported: 0, failed: [], ids: [] };
  for (const filePath of filePaths) {
    const name = path.basename(filePath);
    try {
      const item = await library.save({
        name, source: 'import', link, stage: ({ name }) => files.stageFile({ name, filePath }),
        validate: () => { if (taskId) tasks.typeFor({ id: taskId, actor: 'user' }); },
      });
      result.imported++;
      result.ids?.push(item.id);
    } catch (error) {
      const message = error instanceof Error && /^(Choose a regular file|Files can be up to)/u.test(error.message)
        ? error.message : 'Could not import this file.';
      result.failed.push({ name, message });
    }
  }
  return result;
}

export function bindLibraryFileActions({ library, files, tasks, dialog, getWindow, downloads }: LibraryDialogs & {
  library: Library; files: LibraryFileStore; tasks: TaskService;
}) {
  const drop = (input: { filePaths: string[]; taskId?: string }) => importPaths({ ...input, library, files, tasks });
  return {
    drop,
    pick: async ({ taskId }: { taskId?: string }) => {
      const window = getWindow();
      if (!window) return { imported: 0, failed: [] };
      const { filePaths } = await dialog.showOpenDialog(window, { title: 'Import files', properties: ['openFile', 'multiSelections'] });
      if (filePaths.length > 20) throw new Error('Import up to 20 files at a time.');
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
