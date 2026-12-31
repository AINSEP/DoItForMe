import { readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Dialog } from 'electron';
import { CommandRefusal, defineCommand, jsonOutput } from '@difm/commands';
import { chatRun, type ActiveChatApproval, type CommandCaller } from '@difm/contracts';
import { createSqliteWriteCommands, type SqliteChangeApproval } from '@jini-ai/db/sql-write';
import { z } from 'zod';

const command = defineCommand<CommandCaller>();
const pending = (file: string) => join(dirname(file), 'pending-sql-restore');
const writable = [{ table: 'file_folder_labels', columns: ['folder_id', 'label'] }];
const configuration = (filePath: string) => ({
  filePath, foreignKeys: true, snapshotDirectory: join(dirname(filePath), 'sql-recovery'),
  // Opt in independently of search. Folder labels are plain text and carry no credentials or settings.
  writable, readable: writable,
});

// A chat answer itself writes to the operation log in this database, invalidating Jini's preview.
// The host's confirmation card leaves the database unchanged while the owner decides.
function writeApproval(dialog: Pick<Dialog, 'showMessageBox'>): SqliteChangeApproval {
  return { request: async ({ description, signal }) => {
    if (description.kind !== 'sqlite-write') throw new Error('Expected a database write.');
    const { title, sql, effect, restore } = description;
    const { response } = await dialog.showMessageBox({ type: 'question', title,
      message: 'Rows affected: ' + (effect.directRows + effect.indirectRows),
      detail: sql + '\n\n' + restore, buttons: ['Cancel', 'Apply change'], defaultId: 0, cancelId: 0, signal });
    return response === 1 ? { confirmed: true } : { confirmed: false, reason: 'declined' };
  } };
}

// A live workspace holds prepared statements across turns. Only startup owns the closed database.
export async function restoreBeforeOpen(file: string, dialog: Pick<Dialog, 'showMessageBox'>) {
  const snapshotId = await readFile(pending(file), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
  if (snapshotId === undefined) return;
  await unlink(pending(file));
  const commands = createSqliteWriteCommands({ ...configuration(file), withDatabaseQuiesced: (work) => work(),
    approval: { request: async ({ description, signal }) => {
      if (description.kind !== 'sqlite-restore') throw new Error('Expected a database restore.');
      const { response } = await dialog.showMessageBox({ type: 'warning', message: description.title,
        detail: description.snapshotId + '\n' + description.warning, buttons: ['Cancel', 'Restore database'], defaultId: 0, cancelId: 0, signal });
      return response === 1 ? { confirmed: true } : { confirmed: false, reason: 'declined' };
    } } });
  return commands.restore(snapshotId);
}

function writeRefused(error: unknown): never {
  if (error instanceof Error && /^(SQL refused|SQLite write refused|The SQLite |Could not save a verified SQLite)/u.test(error.message)) {
    throw new CommandRefusal('INPUT', error.message);
  }
  throw error;
}

async function reviewWrite(commands: ReturnType<typeof createSqliteWriteCommands>, sql: string, caller: CommandCaller) {
  const { signal, options } = chatRun(caller);
  const report = options?.onApprovalStateChange;
  // Approval status is stored in app.db. Both updates must fall outside the fingerprinted interval.
  report?.({ pending: true });
  let decision: 'approved' | 'declined' | 'abandoned' = 'abandoned';
  try {
    const result = await commands.write(sql, { signal }).catch(writeRefused);
    decision = 'cancelled' in result ? 'declined' : 'approved';
    return result;
  } finally { report?.({ pending: false, decision }); }
}

export function databaseWrites(file: string, approve: ActiveChatApproval, dialog: Pick<Dialog, 'showMessageBox'>) {
  return [
    command({
      id: 'sqlite_write', risk: 'destructive', handlesApproval: true, input: z.strictObject({ sql: z.string() }), output: jsonOutput,
      example: { sql: "UPDATE file_folder_labels SET label = 'Travel' WHERE label = 'Trips'" },
      usageNotes: 'Only file_folder_labels (folder_id, label) is writable. Keep the snapshotId for recovery.',
      description: 'Preview one INSERT, UPDATE or DELETE on file_folder_labels (folder_id, label).\n'
        + 'Use when: editing Library folder labels with SQL.\nArguments: sql, one statement.\n'
        + 'Returns: changed row counts and snapshotId or a cancellation. Side effects: after approval saves a database copy and applies the statement.\n'
        + 'Fails when: access is refused, the database changes or the SQL is invalid.\nKeywords: SQL write, folder labels. Examples: "Rename Trips labels to Travel with SQL".',
      apply: ({ sql }, caller) => {
        const commands = createSqliteWriteCommands({ ...configuration(file), approval: writeApproval(dialog) });
        return reviewWrite(commands, sql, caller);
      },
    }),
    command({
      id: 'sqlite_restore_snapshot', risk: 'destructive', handlesApproval: true, input: z.strictObject({ snapshotId: z.string() }), output: jsonOutput,
      example: { snapshotId: '1798761600000-00000000000000000000000000000000' },
      usageNotes: 'Use the exact snapshotId from sqlite_write. Restore needs separate approval and confirmation at desktop startup.',
      description: 'Request recovery of the app database from a SQL snapshot.\nUse when: the owner asks to restore a saved database copy.\n'
        + 'Arguments: snapshotId from sqlite_write.\nReturns: whether a restore is pending. Side effects: after approval requests confirmation on next desktop start before replacing the database.\n'
        + 'Fails when: another restore is pending or the snapshot is unavailable at startup.\nKeywords: SQL undo, restore snapshot. Examples: "Restore the database from the last SQL change".',
      apply: async ({ snapshotId }, caller) => {
        const { runId, signal } = chatRun(caller);
        const confirmed = await approve({ descriptor: { id: 'sqlite_restore_snapshot', metadata: {
          title: 'Request database restore?', summary: 'Confirm again at next desktop start. Restoring replaces the entire app database and loses later changes.',
          actionVerb: 'Request restore' } }, input: { snapshotId }, details: [{ label: 'Snapshot', value: snapshotId }],
          danger: true, batchable: false, signal }, runId);
        if (!confirmed) return { pending: false };
        signal.throwIfAborted();
        await writeFile(pending(file), snapshotId, { mode: 0o600, flag: 'wx' });
        return { pending: true };
      },
    }),
  ];
}
