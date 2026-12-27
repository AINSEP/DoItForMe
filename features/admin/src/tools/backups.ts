import { z } from 'zod';
import { CommandRefusal, defineCommand, revisionBinding, type CommandRegistry } from '@difm/commands';
import { backupCreate, backupInterval, backupRestore, backupId, backupRetention, backupScheduleUpdate } from '@difm/contracts';
import type { AdminCaller, BackupPort } from '../core/index.ts';
import { emptyInput } from './input.ts';

const backupRecord = z.strictObject({ id: backupId, createdAt: z.string(), bytes: z.number().int(), encrypted: z.boolean() });
const backupIndex = z.strictObject({
  backups: z.array(backupRecord), pendingRestore: z.boolean(), restoreFailed: z.boolean(), retention: backupRetention,
  schedule: z.strictObject({ interval: backupInterval, nextAt: z.string().optional(), failed: z.literal(true).optional() }),
});

export function registerBackupCommands<C extends AdminCaller>({ registry, backups, saveFile, pickFile, completed, locale }: {
  registry: Pick<CommandRegistry<C>, 'register'>; backups: BackupPort;
  completed?: (file: string) => void;
  /** The person's language, so a card writes dates as Settings does. */
  locale?: () => string;
  saveFile: (id: string) => Promise<string | undefined>; pickFile: () => Promise<string | undefined>;
}) {
  const command = defineCommand<C>();
  registerLocalRestore({ registry, backups, locale });
  registry.register(command({ id: 'workspace.backup.list',
    description: 'List existing workspace backup archives along with the automatic backup schedule, retention counts, and staged restore status.\nUse when: Checking when the last backup ran, inspecting daily/weekly retention counts, or checking whether a restore is pending.\nDon\'t use when: Creating a new backup — use workspace.backup.createLocal instead; changing the backup schedule or retention — use workspace.backup.schedule instead.\nArguments: None (empty object {}).\nReturns: BackupIndex with backups (array of { id, createdAt, bytes, encrypted }), schedule ({ interval, nextAt?, failed? }), retention ({ daily, weekly }), pendingRestore (boolean), and restoreFailed (boolean).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, or UNAVAILABLE if disabled.\nKeywords: list backups, workspace backups, backup schedule, restore status. Examples: "Show my workspace backups and schedule"; "When is my next automatic backup?".',
    input: emptyInput, output: backupIndex, risk: 'read', apply: backups.list }));
  registry.register(command({ id: 'workspace.backup.create',
    description: 'Create a workspace backup archive with optional passphrase encryption from Settings.\nUse when: Called by the desktop UI when the owner creates an encrypted or plain workspace backup.\nDon\'t use when: Acting as the chat assistant — this command is UI-only and secret; use workspace.backup.createLocal for a plain local backup without credentials instead.\nArguments: Optional passphrase (string, 12-1024 chars) to encrypt the archive including credentials.\nReturns: BackupRecord with id, createdAt, bytes, and encrypted (boolean).\nSide effects: Writes a new .difmbackup archive file to the backup directory.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT if passphrase is under 12 or over 1024 chars, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: encrypted backup, create backup with passphrase, archive workspace. Examples: "Create an encrypted workspace backup"; "Back up my workspace with a passphrase".',
    input: backupCreate, output: backupRecord, uiOnly: true, risk: 'secret',
    apply: ({ passphrase }) => backups.create(passphrase) }));
  registry.register(command({ id: 'workspace.backup.createLocal',
    description: 'Create an unencrypted local workspace backup archive immediately without saved credentials.\nUse when: The user asks to back up their workspace right now from chat (for an encrypted backup containing credentials, guide the owner to enter a passphrase in Settings).\nDon\'t use when: Viewing existing backups — use workspace.backup.list instead; changing automatic backup cadence — use workspace.backup.schedule instead.\nArguments: None (empty object {}).\nReturns: BackupRecord with id (filename), createdAt (ISO string), bytes (integer), and encrypted (false).\nSide effects: Writes a new unencrypted .difmbackup archive to local backup storage. Excludes saved vault credentials.\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: create backup, back up workspace, local snapshot, save backup now. Examples: "Make a local backup of my workspace right now"; "Create a quick workspace backup".',
    input: emptyInput, output: backupRecord, risk: 'local-reversible', apply: () => backups.create() }));
  registry.register(command({ id: 'workspace.backup.schedule',
    description: 'Set the automatic workspace backup frequency and/or daily and weekly backup retention counts.\nUse when: Turning automatic backups off, switching between daily and weekly backups, or changing how many daily or weekly backups are retained.\nDon\'t use when: Creating a one-off backup immediately — use workspace.backup.createLocal instead; reading the current schedule — use workspace.backup.list instead.\nArguments: At least one of interval ("off", "daily", or "weekly") or retention ({ daily?: positive integer, weekly?: positive integer }).\nReturns: Nothing (void).\nSide effects: Updates automatic backup schedule and retention settings. Retention pruning takes effect after the next successful automatic backup.\nFails when: Throws CommandRefusal with code INPUT if neither interval nor a retention count is supplied or values are invalid, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: backup schedule, automatic backups, backup retention, daily weekly backups. Examples: "Switch automatic backups to weekly"; "Keep 14 daily backups and 8 weekly backups".',
    input: backupScheduleUpdate, output: z.void(), outputSchema: {}, risk: 'local-reversible',
    example: { interval: 'weekly' }, apply: (input) => backups.schedule(input) }));
  registry.register(command({ id: 'workspace.backup.cancelRestore',
    description: 'Cancel a staged workspace backup restore before the next app launch.\nUse when: Called by the desktop UI when the owner decides to abort a pending restore.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use workspace.backup.list to inspect pendingRestore status.\nArguments: None (empty object {}).\nReturns: Nothing (void).\nSide effects: Clears the staged restore marker so the next app launch does not overwrite workspace data.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on unexpected fields, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: cancel restore, abort backup restore, clear staged restore. Examples: "Cancel the pending workspace restore"; "Stop the staged backup restore".',
    input: emptyInput, output: z.void(), outputSchema: {}, uiOnly: true, risk: 'local-reversible', apply: backups.cancelRestore }));
  registry.register(command({ id: 'workspace.backup.download',
    description: 'Save a copy of an existing workspace backup archive to a file path chosen by the user.\nUse when: Called by the desktop UI when the owner exports or downloads a backup archive.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use workspace.backup.list to see available backups.\nArguments: id (required backup archive filename matching difm-...difmbackup from workspace.backup.list).\nReturns: Boolean (true if the user picked a path and the archive was saved, false if the file picker was cancelled).\nSide effects: Copies the backup archive to the user-selected destination path.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid backup id, or UNAVAILABLE if disabled.\nKeywords: download backup, export backup file, save archive copy. Examples: "Download that workspace backup to my computer"; "Export a copy of the latest backup".',
    input: z.strictObject({ id: backupId }), output: z.boolean(), uiOnly: true, risk: 'read',
    apply: async ({ id }) => {
      const file = await saveFile(id);
      if (!file) return false;
      await backups.download(id, file);
      completed?.(file);
      return true;
    } }));
  registry.register(command({ id: 'workspace.backup.restore',
    description: 'Verify a workspace backup archive and stage it to restore on the next app launch.\nUse when: Called by the desktop UI when the owner chooses a backup archive (by id or file picker) to restore.\nDon\'t use when: Acting as the chat assistant — this command is UI-only and secret; restoring a backup is an owner-only action.\nArguments: Optional id (backup archive filename from workspace.backup.list; omit to open a file picker) and optional passphrase (12-1024 chars for encrypted archives).\nReturns: Boolean (true if verified and staged, false if file selection was cancelled).\nSide effects: Stages a destructive workspace restore to execute on next app launch.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid id or passphrase, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: restore backup, load backup archive, stage restore. Examples: "Restore my workspace from a backup file"; "Stage this backup for restore on restart".',
    input: backupRestore, output: z.boolean(), uiOnly: true, risk: 'secret',
    apply: async (options) => {
      if (options.id) return backups.restore(options);
      const file = await pickFile();
      return file ? backups.restore({ ...options, file }) : false;
    } }));

}

const localRestore = z.strictObject({ id: backupId });

/** The assistant's restore. Encrypted backups need a passphrase, which only the owner types, in Settings. */
function registerLocalRestore<C extends AdminCaller>({ registry, backups, locale }: {
  registry: Pick<CommandRegistry<C>, 'register'>; backups: BackupPort; locale?: () => string;
}) {
  // The same style as the backup list in Settings.
  const when = (createdAt: string, timeZone: string | undefined) =>
    new Intl.DateTimeFormat(locale?.(), { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(createdAt));
  const command = defineCommand<C>();
  const unencrypted = async (id: string) => {
    const backup = (await backups.list()).backups.find((row) => row.id === id);
    if (!backup) throw new CommandRefusal('INPUT', 'Choose a backup ID from workspace.backup.list.');
    if (backup.encrypted) throw new CommandRefusal('INPUT', 'This backup needs a passphrase. The owner restores it in Settings.');
    return backup;
  };
  registry.register(command({ id: 'workspace.backup.restoreLocal',
    approvalCopy: { title: 'Restore this backup?', summary: 'Goes back to an earlier copy of your data.', actionVerb: 'Restore backup' },
    description: 'Stage an unencrypted workspace backup to replace the current data when Do It For Me next starts, after owner approval.\nUse when: the user asks to restore or go back to a backup listed by workspace.backup.list.\nDon\'t use when: the backup is encrypted; the owner restores it in Settings.\nArguments: id (from workspace.backup.list).\nReturns: true once staged.\nSide effects: everything added or changed since the backup is lost at the next start.\nKeywords: restore unencrypted backup, roll back workspace, go back to backup, recover data. Examples: "roll my workspace back to yesterday\'s unencrypted backup"; "replace my current data with an earlier backup".',
    input: localRestore, output: z.boolean(), risk: 'destructive',
    example: { id: 'difm-20260101T000000000Z-00000000.difmbackup' },
    approvalBinding: revisionBinding('1', 'workspace.backup.restoreLocal', localRestore, async ({ id }) => (await unencrypted(id)).createdAt),
    approval: async ({ id }, caller) => ({ title: 'Replace your data with this backup?', confirmLabel: 'Restore backup',
      detail: `Restoring replaces all your current data with the backup made ${when((await unencrypted(id)).createdAt, caller.timeZone)}. Anything added or changed since then is lost. It happens the next time Do It For Me starts.` }),
    apply: async ({ id }) => { await unencrypted(id); return backups.restore({ id }); } }));
}
