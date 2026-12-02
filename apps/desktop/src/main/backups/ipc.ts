import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { ZodError } from 'zod';
import { backupChannels, backupCreate, backupInterval, backupRestore, backupId } from '../../contracts/workspace-backup.ts';
import type { LibraryDialogs } from '../library/files.ts';
import type { startWorkspaceBackups } from './service.ts';

const filters = [{ name: 'Do It For Me backup', extensions: ['difmbackup'] }];

export function registerBackupIpc({ ipcMain, assertSender, backups, dialog, getWindow }: LibraryDialogs & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  backups: Awaited<ReturnType<typeof startWorkspaceBackups>>;
}) {
  function handle(channel: string, action: (input: unknown) => unknown) {
    ipcMain.handle(channel, async (event, input: unknown) => {
      assertSender({ event });
      try { return await action(input); }
      catch (error) {
        if (error instanceof ZodError) throw new Error('The backup options or archive manifest are invalid.');
        if (!(error instanceof Error) || (error as NodeJS.ErrnoException).code) {
          throw new Error('The workspace backup operation failed. Check available disk space, file access and database health.');
        }
        throw error;
      }
    });
  }
  handle(backupChannels.list, backups.list);
  handle(backupChannels.create, (input) => backups.create(backupCreate.parse(input).passphrase));
  handle(backupChannels.schedule, (input) => backups.schedule(backupInterval.parse(input)));
  handle(backupChannels.cancelRestore, backups.cancelRestore);
  handle(backupChannels.download, async (input) => {
    const id = backupId.parse((input as { id?: unknown } | null)?.id);
    const window = getWindow();
    if (!window) return false;
    const selection = await dialog.showSaveDialog(window, { title: 'Save workspace backup', defaultPath: id, filters });
    if (selection.canceled || !selection.filePath) return false;
    await backups.download(id, selection.filePath);
    return true;
  });
  handle(backupChannels.restore, async (input) => {
    const options = backupRestore.parse(input);
    if (options.id) return backups.restore(options);
    const window = getWindow();
    if (!window) return false;
    const selection = await dialog.showOpenDialog(window, { title: 'Open workspace backup', properties: ['openFile'], filters });
    return !selection.canceled && backups.restore({ ...options, file: selection.filePaths[0] });
  });
}
