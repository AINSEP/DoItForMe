import { z } from 'zod';
import { defineCommand, type Caller, type CommandRegistry } from '@difm/commands';
import { backupCreate, backupInterval, backupRestore, backupId, backupRetention, backupScheduleUpdate } from '@difm/contracts';
import type { BackupPort } from '../core/index.ts';
import { emptyInput } from './input.ts';

const backupRecord = z.strictObject({ id: backupId, createdAt: z.string(), bytes: z.number().int(), encrypted: z.boolean() });
const backupIndex = z.strictObject({
  backups: z.array(backupRecord), pendingRestore: z.boolean(), restoreFailed: z.boolean(), retention: backupRetention,
  schedule: z.strictObject({ interval: backupInterval, nextAt: z.string().optional(), failed: z.literal(true).optional() }),
});

export function registerBackupCommands<C extends Caller>({ registry, backups, saveFile, pickFile, completed }: {
  registry: Pick<CommandRegistry<C>, 'register'>; backups: BackupPort;
  completed?: (file: string) => void;
  saveFile: (id: string) => Promise<string | undefined>; pickFile: () => Promise<string | undefined>;
}) {
  const command = defineCommand<C>();
  registry.register(command({ id: 'workspace.backup.list', description: 'Read the backup archive list, schedule, daily and weekly retention counts, and staged restore.',
    input: emptyInput, output: backupIndex, risk: 'read', apply: backups.list }));
  registry.register(command({ id: 'workspace.backup.create', description: 'Create a workspace archive with optional passphrase encryption.',
    input: backupCreate, output: backupRecord, uiOnly: true, risk: 'secret',
    apply: ({ passphrase }) => backups.create(passphrase) }));
  registry.register(command({ id: 'workspace.backup.createLocal', description: 'Create a local workspace backup now without saved credentials. Use workspace.backup.list to check existing backups. For an encrypted backup with credentials, the owner enters a passphrase in Settings.',
    input: emptyInput, output: backupRecord, risk: 'local-reversible', apply: () => backups.create() }));
  registry.register(command({ id: 'workspace.backup.schedule', description: 'Set the automatic backup frequency or the daily and weekly retention counts. Retention takes effect after the next successful automatic backup.',
    input: backupScheduleUpdate, output: z.void(), outputSchema: {}, risk: 'local-reversible',
    example: { interval: 'weekly' }, apply: (input) => backups.schedule(input) }));
  registry.register(command({ id: 'workspace.backup.cancelRestore', description: 'Cancel the staged workspace restore.',
    input: emptyInput, output: z.void(), outputSchema: {}, uiOnly: true, risk: 'local-reversible', apply: backups.cancelRestore }));
  registry.register(command({ id: 'workspace.backup.download', description: 'Save a workspace backup to the location chosen by the user.',
    input: z.strictObject({ id: backupId }), output: z.boolean(), uiOnly: true, risk: 'read',
    apply: async ({ id }) => {
      const file = await saveFile(id);
      if (!file) return false;
      await backups.download(id, file);
      completed?.(file);
      return true;
    } }));
  registry.register(command({ id: 'workspace.backup.restore', description: 'Verify an archive and stage its restore for the next launch.',
    input: backupRestore, output: z.boolean(), uiOnly: true, risk: 'secret',
    apply: async (options) => {
      if (options.id) return backups.restore(options);
      const file = await pickFile();
      return file ? backups.restore({ ...options, file }) : false;
    } }));

}
