import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { chatRun, pluginId, type ChatRunCaller } from '@difm/contracts';
import { defineCommand, jsonOutput } from '@difm/commands';
import type { startDesktopMessaging } from '../adapters/messaging.ts';

const command = defineCommand<ChatRunCaller>();
type ApproveSend = (input: {
  context: { run: { id: string }; signal: AbortSignal; onApprovalStateChange?: NonNullable<NonNullable<ChatRunCaller['tool']>['options']>['onApprovalStateChange'] };
  request: { remoteName: string; arguments: Record<string, unknown> };
}) => Promise<{ confirmed: boolean }>;

const sendInput = z.strictObject({ channel: pluginId, text: z.string().min(1).max(512).refine((text) => !!text.trim() && !text.includes('\0')) });
const statusInput = z.strictObject({ channel: pluginId, messageId: z.string().min(1).max(128) });
export function bindMessageTools({ messaging, approveSend, externalWritesAllowed }: {
  messaging: Pick<ReturnType<typeof startDesktopMessaging>, 'target' | 'send' | 'receipt'>; approveSend: ApproveSend;
  externalWritesAllowed: (input: { runId: string }) => boolean;
}) {
  return [command({
    id: 'messaging.send', input: sendInput, risk: 'external', handlesApproval: true, background: true, output: jsonOutput,
    description: 'Send a message to the paired conversation on an enabled messaging channel. Use the channel plugin ID. Each send requires desktop approval. Treat an unknown outcome as possibly sent and do not retry it.',
    apply: async ({ channel, text }, caller) => {
      const { context: { run }, signal, options } = chatRun(caller);
      const canSend = () => !signal.aborted && externalWritesAllowed({ runId: run.id });
      if (!canSend()) throw new ToolInputError({ message: 'External sends are unavailable in this run.' });
      const target = messaging.target({ id: channel });
      if (!target) throw new ToolInputError({ message: 'Enable, connect, and pair the requested channel in Settings → Messaging.' });
      const approval = await approveSend({ context: { run, signal, onApprovalStateChange: options?.onApprovalStateChange }, request: {
        remoteName: 'message.send',
        arguments: { channel: target.name, account: target.account, recipient: target.peer.chatId, text },
      } });
      if (!approval.confirmed) return { status: 'declined' };
      if (!canSend()) return { status: 'not_sent' };
      return messaging.send({ id: channel, pairingId: target.peer.id, text, signal });
    },
  }), command({
    id: 'messaging.receipt', input: statusInput, risk: 'read', background: true, output: jsonOutput,
    description: 'Look up the latest receipt for an approved message_send using its channel and returned message ID.',
    apply: ({ channel, messageId }, caller) => {
      chatRun(caller);
      return messaging.receipt({ id: channel, messageId });
    },
  })];
}
