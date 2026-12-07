import type { ApprovalProposal } from '../chat-approval-cards.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { CommandRegistry, defineCommand, type Approval, type ApprovalCopy, type Caller, type Operation, type RunCommandOperation } from '@difm/commands';
import type { ToolExecutionContext, ToolExecutionOptions } from '@jini-ai/core';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { z } from 'zod';
import type { AssistantAction } from '../../contracts/assistant-context.ts';
import { redactData, redactSecrets } from '../../contracts/redaction.ts';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import type { ChatAgUi } from '../chat-ipc.ts';
import { COMMAND_CHANNELS, type CommandUiState, type PageHistoryDirection, type PageNavigation } from '../../contracts/commands.ts';

export type CommandCaller = Caller & {
  skill?: string;
  chatScope?: DesktopRunScope;
  timeZone?: string;
  historyAccess?: (id: string) => boolean;
  tool?: { context: ToolExecutionContext; options?: ToolExecutionOptions };
};
export const command = defineCommand<CommandCaller>();
export type DesktopRegistry = CommandRegistry<CommandCaller>;
export const userCall = (): CommandCaller => ({ actor: 'user', origin: 'renderer', scope: 'desktop', turn: randomUUID() });

function phoneApproval(proposal: Approval, caller: CommandCaller) {
  const phone = caller.chatScope?.phone;
  if (!phone || proposal.risk !== 'destructive' || !caller.signal) return;
  const args = z.record(z.string(), z.unknown()).parse(proposal.payload);
  const approval = phone.confirmReview({ connectionLabel: 'Do It For Me', remoteName: proposal.command,
    arguments: args, destructive: true }, caller.signal).then(({ confirmed }) => confirmed);
  return trackApproval(approval, caller);
}

function commandCard(proposal: Approval, signal: AbortSignal, info: ReturnType<DesktopRegistry['describe']>): ApprovalProposal {
  const metadata: Partial<ApprovalCopy> = info?.approvalCopy ?? {};
  const { title, confirmLabel, detail } = proposal.preview ?? { title: undefined, confirmLabel: undefined, detail: undefined };
  return {
    signal, input: proposal.payload, danger: proposal.risk === 'destructive',
    descriptor: { id: proposal.command, inputSchema: info?.inputSchema, metadata: {
      title: metadata.title ?? title,
      summary: metadata.summary ?? 'Review the details before allowing this action.',
      actionVerb: metadata.actionVerb ?? confirmLabel ?? 'Approve',
    } },
    details: detail ? [{ label: 'Review', value: detail }] : [],
  };
}

function relayApproval(relay: ChatAgUi['approve'] | undefined, proposal: Approval, caller: CommandCaller, info: ReturnType<DesktopRegistry['describe']>) {
  const { signal, turn: daemonRunId } = caller;
  if (!signal || caller.actor !== 'agent') return;
  const card = commandCard(proposal, signal, info);
  const approval = caller.chatScope?.approveInChat?.(card) ?? relay?.({
    daemonRunId, proposal: card, signal, ...legacyReview(proposal),
  });
  if (approval) return trackApproval(approval, caller);
}

function legacyReview(proposal: Approval) {
  return {
    title: proposal.preview?.title ?? 'Approve command',
    detail: proposal.preview?.detail ?? JSON.stringify(redactData(proposal.payload), null, 2),
    message: redactSecrets({ input: proposal.description }),
  };
}

async function trackApproval(approval: Promise<boolean>, caller: CommandCaller) {
  const report = caller.tool?.options?.onApprovalStateChange;
  report?.({ pending: true });
  let approved = false;
  try { return approved = await approval; }
  finally { report?.({ pending: false, decision: approved ? 'approved' : caller.signal?.aborted ? 'abandoned' : 'declined' }); }
}

function approvalQueue(changed: () => void) {
  const pending = new Map<string, { proposal: Approval; finish: (approved: boolean) => void }>();
  const queue = (proposal: Approval, caller: CommandCaller) => new Promise<boolean>((resolve) => {
    if (caller.signal?.aborted) { resolve(false); return; }
    const expire = () => finish(false, 'expired');
    const timer = setTimeout(expire, 90_000);
    timer.unref();
    const report = caller.tool?.options?.onApprovalStateChange;
    const finish = (approved: boolean, decision: 'approved' | 'declined' | 'expired' | 'abandoned' = approved ? 'approved' as const : 'declined' as const) => {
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
  });
  return {
    queue,
    list: () => [...pending.values()].map(({ proposal }) => redactData(proposal)),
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

function rendererRelay<T>({ changed, navigationTarget }: {
  changed: () => void; navigationTarget?: () => WebContents | undefined;
}) {
  let global: T | undefined;
  let tabs = new WeakMap<WebContents, T>();
  return {
    send: <Next extends T>(next: Next, inCurrentTab: boolean) => {
      const target = inCurrentTab ? navigationTarget?.() : undefined;
      if (target) {
        tabs.set(target, next);
        target.send(COMMAND_CHANNELS.changed);
      } else {
        global = next;
        tabs = new WeakMap();
        changed();
      }
      return next;
    },
    read: () => {
      const target = navigationTarget?.();
      return (target && tabs.get(target)) ?? global;
    },
  };
}

export function createDesktopCommands({ db, changed, approve, navigationTarget, runOperation }: {
  db: DatabaseSync; changed: () => void; runOperation?: RunCommandOperation; approve?: ChatAgUi['approve']; navigationTarget?: () => WebContents | undefined;
}) {
  const approvals = approvalQueue(changed);
  const registry: DesktopRegistry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: operationLog(db), run: runOperation,
    approve: (proposal, caller) => phoneApproval(proposal, caller) ??
      relayApproval(approve, proposal, caller, registry.describe(proposal.command)) ?? approvals.queue(proposal, caller),
  });
  const navigation = rendererRelay<PageNavigation>({ changed, navigationTarget });
  const assistant = rendererRelay<NonNullable<CommandUiState['assistant']>>({ changed, navigationTarget });
  return {
    registry,
    confirm: ({ title, message, detail, signal, daemonRunId }: Parameters<ChatAgUi['approve']>[0]) =>
      approvals.queue({ id: randomUUID(), command: title, description: message, payload: {},
        preview: { title, detail, confirmLabel: 'Confirm this request' } }, { actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: daemonRunId ?? '', signal }),
    navigate: ({ page }: { page: string }) => navigation.send({ id: randomUUID(), page }, true),
    stepHistory: (direction: PageHistoryDirection) => navigation.send({ id: randomUUID(), direction }, true),
    setAssistant: (action: AssistantAction, { inCurrentTab = false } = {}) => {
      assistant.send({ id: randomUUID(), action }, inCurrentTab);
      return action;
    },
    state: (): CommandUiState => ({ approvals: approvals.list(), navigation: navigation.read() ?? null, assistant: assistant.read() }),
    answer: approvals.answer,
    close: approvals.close,
  };
}

export type DesktopCommands = ReturnType<typeof createDesktopCommands>;

export function registerCommandIpc({ commands, ipcMain, assertSender, invoke }: {
  commands: DesktopCommands; invoke: (raw: unknown) => Promise<unknown>; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const answer = z.strictObject({ id: z.uuid(), approved: z.boolean() });
  ipcMain.handle(COMMAND_CHANNELS.invoke, (event, raw: unknown) => { assertSender({ event }); return invoke(raw); });
  ipcMain.handle(COMMAND_CHANNELS.state, (event) => { assertSender({ event }); return commands.state(); });
  ipcMain.handle(COMMAND_CHANNELS.answer, (event, input: unknown) => { assertSender({ event }); commands.answer(answer.parse(input)); });
  ipcMain.handle(COMMAND_CHANNELS.navigate, (event, input: unknown) => {
    assertSender({ event });
    return commands.registry.invoke('navigation.open', input, userCall());
  });
}
