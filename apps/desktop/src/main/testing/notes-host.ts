import { randomUUID } from 'node:crypto';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { DatabaseSync } from 'node:sqlite';
import { createTrashService, initializeTrash } from '@difm/admin/adapters';
import { CommandRegistry, type Approval } from '@difm/commands';
import type { CommandCaller } from '../commands/service.ts';
import { wireDesktopNotes } from '../composition/bridges/notes-office.ts';
import { bindWorkspaceTrash } from '../composition/bridges/admin-trash-workspace.ts';
import { migrateTaskEventLinks } from '../composition/bridges/goals-storage.ts';
import { sqliteClient } from '../sqlite-client.ts';
import { createTaskService } from '../composition/bridges/tasks-persistence.ts';
import { desktopTaskState, desktopTaskPluginId, todoDefinition } from '../composition/bridges/tasks-persistence.ts';

const cast = <T>(value: unknown) => value as T;

/** The real notes wiring, Trash, tasks and command registry over one database file. */
export async function openNotesHost(file: string, { desktop = true, approve = async (_proposal: Approval): Promise<boolean> => true } = {}) {
  const db = new DatabaseSync(file);
  initializeTrash(db);
  // The task service reads the event-source table, which its own migration creates.
  await migrateTaskEventLinks({ kernel: sqliteKernel({ source: sqliteClient({ db, file }) }) });
  let clock = 3000;
  const trash = createTrashService({ db, retention: () => 'never', changed: () => {}, now: () => clock });
  const tasks = createTaskService({ db, changed: () => {},
    pluginState: ({ id }) => id === desktopTaskPluginId ? desktopTaskState : undefined });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const wiring = wireDesktopNotes(cast({ db, file, trash, tasks, stickyDesktop: desktop, pdf: { api: {}, library: { list: () => [] } },
    packages: {}, dialog: {}, word: {}, window: () => undefined, now: () => ++clock, newId: randomUUID, changed: () => {} }));
  // Workspace Trash also registers custom pages; these cases only need that table to exist.
  db.exec('CREATE TABLE IF NOT EXISTS editable_views (id TEXT PRIMARY KEY, draft TEXT, saved INTEGER, pinned INTEGER, page_meta TEXT, revision INTEGER)');
  bindWorkspaceTrash({ db, trash, refresh: { notes: () => {}, tasks: () => {}, views: () => {} } });
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: () => clock, log: () => {}, approve });
  const handlers = new Map<string, (event: unknown, input: unknown) => unknown>();
  wiring.registerIpc(cast({ registry, navigate: () => {}, assertSender: () => {},
    ipcMain: { handle: (channel: string, run: (event: unknown, input: unknown) => unknown) => { handlers.set(channel, run); } } }));
  const ipc = (channel: string, input: unknown) => handlers.get(channel)!({}, input);
  return { db, trash, tasks, wiring, registry, ipc };
}

export const userTurn = (turn: string = randomUUID()): CommandCaller => ({ actor: 'user', origin: 'renderer', scope: 'desktop', turn });
export const agentTurn = (turn: string = randomUUID()): CommandCaller => ({ actor: 'agent', origin: 'ai-run', scope: 'chat', turn });
