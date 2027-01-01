import type { ActiveChatApproval, ApprovalRelay, CommandContribution } from '@difm/contracts';
import { allowedBySchedule } from '../../schedule-approval-relay.ts';
import { approvalChannels } from '../../../contracts/chat-approval.ts';
import { createChatApprovalCards, type ChatApprovalCards, createChatRunStore, createChatAgUiApprovals } from '../bridges/chat-adapters.ts';
import { type DesktopCommands, type CommandCaller } from '../../commands/service.ts';
import { type ChatVaultKeys as FastApiKeys } from '../bridges/vault-chat.ts';
import { nativeText } from '../../localized-dialog.ts';
import { createAppValues } from '../../app-values.ts';
import { createChatDatabase } from '../../chat-database.ts';
import { omitDesktopVaultKey } from '../bridges/vault-chat.ts';
import { ChatAgUi } from '../../chat-ipc.ts';
import { type DesktopChat } from '../../desktop-chat-main.ts';
import { createDesktopAgentRuntime } from '../../desktop-agent-runtime.ts';
import { startDesktopInventory } from '../../desktop-inventory-cache.ts';
import { registerChatCommands } from '@difm/chat/tools';
import { mountChatCommands, mountChatStreams } from '../transport/chat.ts';
import { createCheckedIpc, type AssertSender } from '../transport/handle-ipc.ts';
import type { ServicePorts } from '../ports.ts';

export function openChatHistory({ userData, packages, report, diagnostics }: Parameters<typeof createChatDatabase>[0]) {
  const chats = createChatDatabase({ userData, packages, report, diagnostics });
  const { conversations } = chats;
  const runs = createChatRunStore({ db: chats.db, saveMessage: conversations.saveMessage, ...chats.sessions, report });
  const historyReady = chats.eventLog.then(async (eventLog) => {
    if (chats.migrationError) throw chats.migrationError;
    await runs.recover({ eventLog });
    await chats.backfillUsage().catch((error: unknown) => report?.({ operation: 'chat.usage.backfill', error }));
    return eventLog;
  });
  return { chats, conversations, runs, historyReady };
}

type ChatBinding = ConstructorParameters<typeof ChatAgUi>[0]['ports'] &
  Omit<Parameters<typeof registerChatCommands>[0], 'chat'> & { ipcMain: ServicePorts['ipcMain']; assertSender: AssertSender; registry: DesktopCommands['registry'] };

export function bindChat({ ipcMain, assertSender, ...ports }: ChatBinding, cards: ChatApprovalCards) {
  const chat = new ChatAgUi({ ports, approvals: createChatAgUiApprovals(), cards });
  const commands: CommandContribution<CommandCaller> = {
    id: 'chat', bind: (registry) => registerChatCommands({ ...ports, registry, chat }),
  };
  commands.bind(ports.registry);
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  mountChatCommands(ipc, ports.registry);
  return { chat, detachReaders: mountChatStreams(ipc, chat) };
}

export function bindChatApproval({ publishChange, diagnostics }: Pick<ServicePorts, 'publishChange' | 'diagnostics'>) {
  let chat: ChatAgUi | undefined;
  let scopeOf: DesktopChat['scopeOf'] | undefined;
  const request: ApprovalRelay = (request) => {
    const scope = request.daemonRunId ? scopeOf?.({ runId: request.daemonRunId }) : undefined;
    const ask = () => {
      if (scope?.approveInChat) return request.proposal ? scope.approveInChat(request.proposal) : Promise.resolve(false);
      return chat?.approve(request);
    };
    if (!scope?.scheduled || !request.proposal?.approvalSubject) return ask();
    return Promise.resolve(allowedBySchedule(scope, request.proposal)).then((allowed) => allowed || ask() || false);
  };
  const approveActive: ActiveChatApproval = (proposal, runId) => chat?.approveActive(proposal, runId);
  return {
    request, approveActive,
    bindChat: (ports: Parameters<typeof bindChat>[0], { locale, t, commands }: { locale: () => string; t: ReturnType<typeof nativeText>; commands: DesktopCommands }) => {
      void ports.ready.then((service) => { scopeOf = service.scopeOf; })
        .catch((error: unknown) => diagnostics?.record({ operation: 'chat.initialize', error }));
      const binding = bindChat(ports, createChatApprovalCards({ locale, t, changed: () => {
        // A command can open a workspace page before requesting approval. Reveal its existing chat card in the dock.
        if (chat?.pendingApproval()) commands.setAssistant({ type: 'open' });
        publishChange({ channel: approvalChannels.changed });
      } }));
      chat = binding.chat;
      return binding;
    },
  };
}

export function wireAgentRuntime({ userData, runtimeEnv, values, publishInventory, fastApi, bundledDir, diagnostics }:
  Pick<ServicePorts, 'userData' | 'runtimeEnv' | 'publishInventory' | 'bundledDir' | 'diagnostics'> & { values: ReturnType<typeof createAppValues>; fastApi: FastApiKeys }) {
  const readyRuntime = createDesktopAgentRuntime({ baseEnv: omitDesktopVaultKey({ env: runtimeEnv }), openCodeKey: fastApi.openCodeKey, bundledDir, userData });
  const inventory = startDesktopInventory({
    userData, values, scan: async (input) => (await readyRuntime).scanAgents(input), publish: (agents) => publishInventory({ agents }), additional: fastApi.engine, report: diagnostics?.record,
  });
  return { readyRuntime, inventory };
}
