import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { backupChannels, backupCreate, backupInterval, backupRestore, backupId } from '../../contracts/workspace-backup.ts';
import { emptyInput } from '../commands/actions.ts';
import { command, userCall, type DesktopRegistry } from '../commands/service.ts';
import type { LibraryDialogs } from '../composition/bridges/library-files.ts';
import type { startWorkspaceBackups } from './service.ts';

const filters = [{ name: 'Do It For Me backup', extensions: ['difmbackup'] }];
const backupRecord = z.strictObject({ id: backupId, createdAt: z.string(), bytes: z.number().int(), encrypted: z.boolean() });
const backupIndex = z.strictObject({
  backups: z.array(backupRecord), pendingRestore: z.boolean(), restoreFailed: z.boolean(),
  schedule: z.strictObject({ interval: backupInterval, nextAt: z.string().optional(), failed: z.literal(true).optional() }),
});

function registerBackupWrites(registry: DesktopRegistry, backups: Awaited<ReturnType<typeof startWorkspaceBackups>>) {
  registry.register(command({ id: 'workspace.backup.list', description: 'Read the backup archive list, schedule and staged restore.',
    input: emptyInput, output: backupIndex, risk: 'read', apply: backups.list }));
  registry.register(command({ id: 'workspace.backup.create', description: 'Create a workspace archive with optional passphrase encryption.',
    input: backupCreate, output: backupRecord, uiOnly: true, risk: 'secret',
    apply: ({ passphrase }) => backups.create(passphrase) }));
  registry.register(command({ id: 'workspace.backup.createLocal', description: 'Create a local workspace backup now without saved credentials. Use workspace.backup.list to check existing backups. For an encrypted backup with credentials, the owner enters a passphrase in Settings.',
    input: emptyInput, output: backupRecord, risk: 'local-reversible', apply: () => backups.create() }));
  registry.register(command({ id: 'workspace.backup.schedule', description: 'Set the frequency of automatic workspace backups.',
    input: backupInterval, output: z.void(), outputSchema: {}, risk: 'local-reversible', example: 'weekly', apply: backups.schedule }));
}

export function registerBackupIpc({ registry, ipcMain, assertSender, backups, dialog, getWindow }: LibraryDialogs & {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  backups: Awaited<ReturnType<typeof startWorkspaceBackups>>;
}) {
  registerBackupWrites(registry, backups);
  registry.register(command({ id: 'workspace.backup.cancelRestore', description: 'Cancel the staged workspace restore.',
    input: emptyInput, output: z.void(), outputSchema: {}, uiOnly: true, risk: 'local-reversible', apply: backups.cancelRestore }));
  registry.register(command({ id: 'workspace.backup.download', description: 'Save a workspace backup to the location chosen by the user.',
    input: z.strictObject({ id: backupId }), output: z.boolean(), uiOnly: true, risk: 'read',
    apply: async ({ id }) => {
      const window = getWindow();
      if (!window) return false;
      const selection = await dialog.showSaveDialog(window, { title: 'Save workspace backup', defaultPath: id, filters });
      if (selection.canceled || !selection.filePath) return false;
      await backups.download(id, selection.filePath);
      return true;
    } }));
  registry.register(command({ id: 'workspace.backup.restore', description: 'Verify an archive and stage its restore for the next launch.',
    input: backupRestore, output: z.boolean(), uiOnly: true, risk: 'secret',
    apply: async (options) => {
      if (options.id) return backups.restore(options);
      const window = getWindow();
      if (!window) return false;
      const selection = await dialog.showOpenDialog(window, { title: 'Open workspace backup', properties: ['openFile'], filters });
      return !selection.canceled && backups.restore({ ...options, file: selection.filePaths[0] });
    } }));

  for (const action of ['list', 'create', 'schedule', 'download', 'restore', 'cancelRestore'] as const) {
    ipcMain.handle(backupChannels[action], async (event, input: unknown) => {
      assertSender({ event });
      try {
        if (action === 'create' && backupCreate.parse(input ?? {}).passphrase === undefined) {
          return await registry.invoke('workspace.backup.createLocal', {}, userCall());
        }
        return await registry.invoke('workspace.backup.' + action, input ?? {}, userCall());
      }
      catch (error) {
        if (error instanceof z.ZodError) throw new Error('The backup options or archive manifest are invalid.');
        if (!(error instanceof Error) || (error as NodeJS.ErrnoException).code) {
          throw new Error('The workspace backup operation failed. Check available disk space, file access and database health.');
        }
        throw error;
      }
    });
  }
}
