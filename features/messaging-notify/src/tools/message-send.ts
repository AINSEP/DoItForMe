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
    description: 'Send a text message to the paired recipient on an enabled messaging channel after desktop approval.\nUse when: Delivering a message to the user\'s paired phone or chat channel (for example Telegram) using a plugin ID from messaging.connections.\nDon\'t use when: Checking delivery status of a message already sent — use messaging.receipt instead; showing a local desktop bell alert — use notification.test instead.\nArguments: channel (required plugin ID from messaging.connections) and text (required non-empty string, max 512 chars, no NUL characters).\nReturns: Object with status ("sent" or provider confirmation, "declined", "not_sent", "unknown", or "rate_limited") and optional messageId (use with messaging.receipt). Treat status "unknown" as possibly sent and do not retry.\nSide effects: Prompts for desktop approval, transmits an external message to the paired recipient if approved, and persists the delivery receipt.\nFails when: Throws CommandRefusal with code INPUT on invalid channel/text, ToolInputError if external sends are disallowed in this run or the channel is not enabled/connected/paired, or UNAVAILABLE if disabled.\nKeywords: send message, text phone, send telegram, message paired chat. Examples: "Send a message to my phone saying the report is ready"; "Text my paired Telegram chat with a quick summary".',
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
    description: 'Look up the latest delivery receipt for a previously approved messaging.send call.\nUse when: Checking whether a sent message was delivered or what state was recorded for a returned messageId.\nDon\'t use when: Sending a new message — use messaging.send instead; checking overall channel connection health — use messaging.connections or messaging.status instead.\nArguments: channel (required messaging plugin ID) and messageId (required string, 1-128 chars; returned by messaging.send).\nReturns: Stored delivery receipt object for the paired recipient and messageId, or { state: "unavailable" } if none is found or the channel is not paired.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid arguments or outside a chat run, or UNAVAILABLE if disabled.\nKeywords: message receipt, delivery status, did message send, check sent text. Examples: "Check if my last message to my phone was delivered"; "Look up the delivery receipt for that message".',
    apply: ({ channel, messageId }, caller) => {
      chatRun(caller);
      return messaging.receipt({ id: channel, messageId });
    },
  })];
}
