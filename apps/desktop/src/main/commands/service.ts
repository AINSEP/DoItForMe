import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { CommandRegistry, defineCommand, type Approval, type Caller, type Operation } from '@difm/commands';
import type { ToolExecutionContext, ToolExecutionOptions } from '@jini-ai/core';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { COMMAND_CHANNELS, type CommandUiState } from '../../contracts/commands.ts';

export type CommandCaller = Caller & {
  tool?: { context: ToolExecutionContext; options?: ToolExecutionOptions };
};
export const command = defineCommand<CommandCaller>();
export type DesktopRegistry = CommandRegistry<CommandCaller>;
export const userCall = (): CommandCaller => ({ actor: 'user', scope: 'desktop', turn: randomUUID() });

function approvalQueue(changed: () => void) {
  const pending = new Map<string, { proposal: Approval; finish: (approved: boolean) => void }>();
  return {
    approve: (proposal: Approval, caller: CommandCaller) => new Promise<boolean>((resolve) => {
      if (caller.signal?.aborted) { resolve(false); return; }
      const expire = () => finish(false, 'expired');
      const timer = setTimeout(expire, 90_000);
      timer.unref();
      const report = caller.tool?.options?.onApprovalStateChange;
      const finish = (approved: boolean, decision: 'approved' | 'declined' | 'expired' = approved ? 'approved' as const : 'declined' as const) => {
        pending.delete(proposal.id);
        clearTimeout(timer);
        caller.signal?.removeEventListener('abort', expire);
        report?.({ pending: false, decision });
        resolve(approved);
        changed();
      };
      pending.set(proposal.id, { proposal, finish });
      report?.({ pending: true });
      caller.signal?.addEventListener('abort', expire, { once: true });
      changed();
    }),
    list: () => [...pending.values()].map(({ proposal: { targetRevision: _targetRevision, ...proposal } }) => proposal),
    answer: ({ id, approved }: { id: string; approved: boolean }) => {
      const request = pending.get(id);
      if (!request) throw new Error('This command proposal has expired.');
      request.finish(approved);
    },
    close: () => { for (const { finish } of pending.values()) finish(false); },
  };
}

function operationLog(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS command_operations (
    id TEXT PRIMARY KEY, command TEXT NOT NULL, actor TEXT NOT NULL, scope TEXT NOT NULL,
    turn TEXT NOT NULL, risk TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL
  ) STRICT`);
  const write = db.prepare(`INSERT INTO command_operations VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET state = excluded.state, risk = excluded.risk`);
  return ({ id, command: name, actor, scope, turn, risk, at, state }: Operation) =>
    { write.run(id, name, actor, scope, turn, risk, at, state); };
}

export function createDesktopCommands({ db, changed }: { db: DatabaseSync; changed: () => void }) {
  const approvals = approvalQueue(changed);
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: operationLog(db), approve: approvals.approve });
  let navigation: CommandUiState['navigation'] = null;
  return {
    registry,
    navigate: ({ page }: { page: string }) => {
      navigation = { id: randomUUID(), page };
      changed();
      return navigation;
    },
    state: (): CommandUiState => ({ approvals: approvals.list(), navigation }),
    answer: approvals.answer,
    close: approvals.close,
  };
}

export type DesktopCommands = ReturnType<typeof createDesktopCommands>;

export function registerCommandIpc({ commands, ipcMain, assertSender }: {
  commands: DesktopCommands; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const answer = z.strictObject({ id: z.uuid(), approved: z.boolean() });
  ipcMain.handle(COMMAND_CHANNELS.state, (event) => { assertSender({ event }); return commands.state(); });
  ipcMain.handle(COMMAND_CHANNELS.answer, (event, input: unknown) => { assertSender({ event }); commands.answer(answer.parse(input)); });
  ipcMain.handle(COMMAND_CHANNELS.navigate, (event, input: unknown) => {
    assertSender({ event });
    return commands.registry.invoke('navigation.open', input, userCall());
  });
}
