import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { pluginId } from '../contracts/plugins.ts';
import type { bindDesktopConfirmation } from './external-mcp-confirmation.ts';
import type { startDesktopMessaging } from './messaging-wiring.ts';

const sendInput = z.strictObject({ channel: pluginId, text: z.string().min(1).max(512).refine((text) => !!text.trim() && !text.includes('\0')) });
const statusInput = z.strictObject({ channel: pluginId, messageId: z.string().min(1).max(128) });
const policy = { authorize: ({ principal }: { principal: { id: string } }) =>
  principal.id === 'desktop-operator' ? 'allow' as const : 'deny' as const };

export function bindMessageTools({ messaging, confirm, externalWritesAllowed }: {
  messaging: ReturnType<typeof startDesktopMessaging>; confirm: ReturnType<typeof bindDesktopConfirmation>;
  externalWritesAllowed: (input: { runId: string }) => boolean;
}): ToolRegistration[] {
  const approveSend = confirm({ label: 'external message', confirmation: 'Send this exact message to the paired recipient?' });
  return [{
    descriptor: { id: 'message_send', readOnly: false, sideEffects: 'mutates-durable-state',
      metadata: { title: 'Send external message', approval: { class: 'publish', confirmation: 'direct' } }, inputSchema: z.toJSONSchema(sendInput),
      description: 'Send a message to the paired conversation on an enabled messaging channel. Use the channel plugin ID. Each send requires desktop approval. Treat an unknown outcome as possibly sent and do not retry it.' },
    policy,
    handler: async ({ input, run, signal }, options) => {
      const parsed = sendInput.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: 'Provide a channel plugin ID and up to 512 characters of message text.' });
      const { channel, text } = parsed.data;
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
  }, {
    descriptor: { id: 'message_status', readOnly: true, inputSchema: z.toJSONSchema(statusInput),
      description: 'Look up the latest receipt for an approved message_send using its channel and returned message ID.' },
    policy,
    handler: async ({ input }) => {
      const parsed = statusInput.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: 'Provide a channel plugin ID and a message ID.' });
      const { channel, messageId } = parsed.data;
      return messaging.receipt({ id: channel, messageId });
    },
  }];
}
