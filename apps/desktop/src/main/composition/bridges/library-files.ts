import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import type { Library } from '@difm/library-media';
import { libraryItem, type LibraryFileStore } from '@difm/library-media';
import type { BrowserWindow, dialog as electronDialog } from 'electron';
import type { LibraryImport } from '../../../contracts/library.ts';
import type { TaskService } from '../../tasks/service.ts';

export type LibraryDialogs = {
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
    export: async ({ id }: { id: string }) => {
      const item = libraryItem({ library, id });
      const window = getWindow();
      if (!window) return false;
      const { canceled, filePath } = await dialog.showSaveDialog(window, { title: 'Save a copy', defaultPath: item.name });
      if (canceled || !filePath) return false;
      try { await copyFile(files.blobPath(item), filePath, constants.COPYFILE_EXCL); }
      catch (error) { throw new Error(catalogLibrarySaveFailure(error)); }
      return true;
    },
  };
}

function catalogLibrarySaveFailure(error: unknown) {
  return (error as NodeJS.ErrnoException | null)?.code === 'EEXIST'
    ? 'Choose a new filename. That file already exists.' : 'Could not save the Library file.';
}
