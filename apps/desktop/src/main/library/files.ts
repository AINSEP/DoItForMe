import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import type { Library } from '@difm/library';
import type { createLibraryFiles } from '@difm/library/node';
import type { BrowserWindow, dialog as electronDialog } from 'electron';
import type { LibraryImport } from '../../contracts/library.ts';
import type { TaskService } from '../tasks/service.ts';

export type LibraryFileStore = ReturnType<typeof createLibraryFiles>;
export type LibraryDialogs = {
  getWindow: () => BrowserWindow | undefined;
  dialog: Pick<typeof electronDialog, 'showOpenDialog' | 'showMessageBox' | 'showSaveDialog'>;
};

export function libraryItem({ library, id }: { library: Library; id: string }) {
  const item = library.get({ id });
  if (!item) throw new Error('Library item is unavailable.');
  return item;
}

async function importPaths({ library, files, filePaths, taskId, tasks }: {
  library: Library; files: LibraryFileStore; filePaths: string[]; tasks: TaskService; taskId?: string;
}): Promise<LibraryImport> {
  if (taskId) tasks.typeFor({ id: taskId, actor: 'user' });
  const link = taskId ? { kind: 'task' as const, targetId: taskId } : undefined;
  const result: LibraryImport = { imported: 0, failed: [] };
  for (const filePath of filePaths) {
    const name = path.basename(filePath);
    try {
      await library.save({
        name, source: 'import', link, stage: ({ name }) => files.stageFile({ name, filePath }),
        validate: () => { if (taskId) tasks.typeFor({ id: taskId, actor: 'user' }); },
      });
      result.imported++;
    } catch (error) {
      const message = error instanceof Error && /^(Choose a regular file|Files can be up to)/u.test(error.message)
        ? error.message : 'Could not import this file.';
      result.failed.push({ name, message });
    }
  }
  return result;
}

export function bindLibraryFileActions({ library, files, tasks, dialog, getWindow }: LibraryDialogs & {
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
    delete: async ({ id }: { id: string }) => {
      const item = libraryItem({ library, id });
      const window = getWindow();
      if (!window) return false;
      const { response } = await dialog.showMessageBox(window, {
        type: 'warning', title: 'Delete Library item?', message: `Delete “${item.name}” from the Library?`,
        detail: 'The item and its links to tasks, chats, and plugins will be removed.',
        buttons: ['Cancel', 'Delete'], defaultId: 0, cancelId: 0, noLink: true,
      });
      if (response !== 1) return false;
      await library.delete({ id });
      return true;
    },
    export: async ({ id }: { id: string }) => {
      const item = libraryItem({ library, id });
      const window = getWindow();
      if (!window) return false;
      const { canceled, filePath } = await dialog.showSaveDialog(window, { title: 'Save a copy', defaultPath: item.name });
      if (canceled || !filePath) return false;
      try { await copyFile(files.blobPath(item), filePath, constants.COPYFILE_EXCL); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('Choose a new filename. That file already exists.');
        throw new Error('Could not save the Library file.');
      }
      return true;
    },
  };
}
