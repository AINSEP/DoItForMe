import { chatFileChannels } from '../../../contracts/chat-files.ts';
import type { WebContents } from 'electron';
import { z } from 'zod';
import { CHAT_CHANNELS } from '@difm/contracts';
import { approvalChannels, approvalTool } from '../../../contracts/chat-approval.ts';
import { isAgUiTerminal } from '../../../contracts/chat-ag-ui.ts';
import { chatSearchChannel } from '../../../contracts/chat-search.ts';
import type { ChatAgUi } from '../../chat-ipc.ts';
import type { DesktopRegistry } from '../../commands/service.ts';
import { discardResult, emptyArgs, mountCommandRoutes, type CommandRoute } from './command-routes.ts';
import type { CheckedIpc } from './handle-ipc.ts';

export const chatCommandRoutes = [
  [CHAT_CHANNELS.redact, 'chat.redact', (text) => ({ text })],
  [CHAT_CHANNELS.agentPluginExclusions, 'chat.excludeAgentPlugins', undefined, discardResult],
  [approvalChannels.answer, approvalTool],
  [approvalChannels.pending, 'chat.pendingApproval', emptyArgs],
  [chatSearchChannel, 'chat.search'],
  [CHAT_CHANNELS.listConversations, 'chat.list', emptyArgs],
  [CHAT_CHANNELS.createConversation, 'chat.create', emptyArgs],
  [CHAT_CHANNELS.loadConversation, 'chat.history'],
  [CHAT_CHANNELS.renameConversation, 'chat.rename'],
  [CHAT_CHANNELS.deleteConversation, 'chat.delete'],
  [CHAT_CHANNELS.inventory, 'chat.agents', emptyArgs],
  [CHAT_CHANNELS.rescan, 'chat.rescanAgents', emptyArgs],
  [CHAT_CHANNELS.readSelection, 'chat.getSelection', emptyArgs],
  [CHAT_CHANNELS.saveSelection, 'chat.setSelection', undefined, discardResult],
  [chatFileChannels.upload, 'chat.uploadFiles'],
  [chatFileChannels.resolve, 'chat.resolveFiles'],
  [chatFileChannels.references, 'chat.readReferences'],
  [chatFileChannels.saveReferences, 'chat.saveReferences'],
  [chatFileChannels.openPublicLink, 'chat.openPublicLink', undefined, discardResult],
] as const satisfies readonly CommandRoute[];

export function mountChatCommands(ipc: CheckedIpc, registry: DesktopRegistry) {
  mountCommandRoutes({ ...ipc, registry, routes: chatCommandRoutes });
}

const id = z.string().regex(/^[\w-]{1,80}$/u, 'Invalid chat or message ID.');
const start = z.object({ deliveryId: id, input: z.unknown() });
const detachReader = z.object({ deliveryId: id });
const stop = z.object({ runId: id });
export const electronChatDelivery = [CHAT_CHANNELS.start, CHAT_CHANNELS.detach, CHAT_CHANNELS.stop] as const;

export function mountChatStreams({ handleIpc, handlePort }: CheckedIpc, chat: Pick<ChatAgUi, 'open' | 'stop' | 'liveDocument'>) {
  const readers = new Map<string, { sender: WebContents; detach: () => void }>();
  const owner = 'app';
  handlePort(electronChatDelivery[0], start, ({ deliveryId, input }, { sender, senderFrame }) => {
    if (readers.has(deliveryId)) throw new Error('This chat reader already exists.');
    let detach: (() => void) | undefined;
    let ended = false;
    const close = () => {
      ended = true;
      detach?.();
      readers.delete(deliveryId);
      sender.removeListener('destroyed', close);
    };
    detach = chat.open({ raw: input, owner, sink: (frame) => {
      if (!sender.isDestroyed() && senderFrame === sender.mainFrame && !senderFrame?.detached) {
        sender.send(CHAT_CHANNELS.event, { deliveryId, event: frame });
      }
      if (isAgUiTerminal(frame)) close();
    } });
    if (ended) detach?.();
    else {
      readers.set(deliveryId, { sender, detach: close });
      sender.once('destroyed', close);
    }
  });
  handlePort(electronChatDelivery[1], detachReader, ({ deliveryId }, { sender }) => {
    const reader = readers.get(deliveryId);
    if (reader?.sender === sender) reader.detach();
  });
  handlePort(electronChatDelivery[2], stop, ({ runId }) => chat.stop({ runId, owner }));
  // A request/response continuation for an active stream, not an assistant command.
  handleIpc(CHAT_CHANNELS.liveDocument, (raw) => chat.liveDocument(raw));
  return () => { for (const reader of readers.values()) reader.detach(); };
}
