import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { chatRun, maxMessageAttachments, pluginId, type ApprovalSubject, type ChatFailureReporter, type ChatRunCaller } from '@difm/contracts';
import { defineCommand, jsonOutput } from '@difm/commands';
import type { startDesktopMessaging } from '../adapters/messaging.ts';
import { listFiles, partialDelivery, prepareMessageFiles, readApprovedFiles, sendMessageFiles, type MessageFileSource, type PreparedFile } from './message-files.ts';

const command = defineCommand<ChatRunCaller>();
export type ApproveSend = (input: {
  context: { run: { id: string }; signal: AbortSignal; onApprovalStateChange?: NonNullable<NonNullable<ChatRunCaller['tool']>['options']>['onApprovalStateChange'] };
  /** `destructive` gives the card the danger look: a sent message cannot be taken back. */
  request: { remoteName: string; arguments: Record<string, unknown>; destructive: true; approvalSubject: ApprovalSubject };
}) => Promise<{ confirmed: boolean; result?: unknown }>;

const declineResult = z.object({ reason: z.literal('declined') });
export const unapprovedSendStatus = (result: unknown) => declineResult.safeParse(result).success ? 'declined' as const : 'not_sent' as const;

export const messageText = z.string().min(1).max(512).refine((text) => !!text.trim() && !text.includes('\0'));
const fileIds = z.array(z.string().min(1).max(128)).min(1).max(maxMessageAttachments).refine((ids) => new Set(ids).size === ids.length);
const sendInput = z.strictObject({ channel: pluginId, text: messageText,
  files: fileIds.optional() });
const statusInput = z.strictObject({ channel: pluginId, messageId: z.string().min(1).max(128) });
export type SendPorts = {
  messaging: Pick<ReturnType<typeof startDesktopMessaging>, 'target' | 'send' | 'attach' | 'receipt'>; approveSend: ApproveSend; approveFileSend: ApproveSend;
  externalWritesAllowed: (input: { runId: string }) => boolean; files: MessageFileSource; report?: ChatFailureReporter;
};
type Target = NonNullable<ReturnType<SendPorts['messaging']['target']>>;

/** Refuses the whole message before any card when a file cannot go with it. */
export async function sendTarget({ messaging, files }: Pick<SendPorts, 'messaging' | 'files'>, { channel, ids, runId }: {
  channel: string; ids: readonly string[] | undefined; runId: string;
}) {
  const target = messaging.target({ id: channel });
  if (!target) throw new ToolInputError({ message: 'Enable, connect, and pair the requested channel in Settings → Messaging.' });
  if (ids && !target.attaches) throw new ToolInputError({ message: `${target.name} cannot send files. Nothing was sent.` });
  return { target, prepared: ids ? await prepareMessageFiles(files, { ids, runId }) : [] };
}

export function approvalArguments({ target, text, prepared }: { target: Target; text: string; prepared: readonly PreparedFile[] }) {
  const listed = listFiles(prepared);
  return { channel: target.name, account: target.account, recipient: target.peer.chatId, text, ...(listed.length ? { files: listed } : {}) };
}

/** Only text may vary. Sending a new file or changing its bytes needs separate approval. */
export function messageSubject(toolId: 'messaging.send' | 'messaging.draft.send', { channel, target, text, prepared }: {
  channel: string; target: Target; text: string; prepared: readonly PreparedFile[];
}): ApprovalSubject {
  const files = listFiles(prepared);
  return { toolId, title: toolId === 'messaging.send' ? 'Send this message?' : 'Send this draft?',
    target: { channel, pairing: target.peer.id, recipient: target.peer.chatId, account: target.account, files: prepared },
    revision: target.revision, content: { text },
    rows: [{ label: 'Channel', value: target.name }, { label: 'Account', value: target.account }, { label: 'Message', value: text },
      ...files.map((value) => ({ label: 'File', value: String(value) }))] };
}

export async function sendWithFiles({ messaging, files, report }: Pick<SendPorts, 'messaging' | 'files' | 'report'>, { channel, pairingId, text, prepared, signal, canSend }: {
  channel: string; pairingId: string; text: string; prepared: readonly PreparedFile[]; signal: AbortSignal; canSend: () => boolean;
}) {
  const approved = await readApprovedFiles(files, prepared, report);
  if (!approved) return { status: 'not_sent', note: 'A file changed or was removed after approval, so neither the text nor any file was sent.' };
  if (!canSend()) return { status: 'not_sent' };
  const sent = await messaging.send({ id: channel, pairingId, text, signal });
  if (!approved.length) return sent;
  if (!('messageId' in sent)) {
    return { ...sent, files: approved.map(({ name }) => ({ name, status: 'not_sent' })), note: 'The text was not confirmed, so no file was sent. Do not retry.' };
  }
  const results = await sendMessageFiles({ files: approved, canSend, report,
    attach: (attachment) => messaging.attach({ id: channel, pairingId, attachment, signal }) });
  return { ...sent, files: results, ...partialDelivery(results) };
}

function bindSendMessage({ messaging, approveSend, approveFileSend, externalWritesAllowed, files, report }: SendPorts) {
  return async ({ channel, text, files: ids }: z.output<typeof sendInput>, caller: ChatRunCaller) => {
    const { context: { run }, signal, options } = chatRun(caller);
    const canSend = () => !signal.aborted && externalWritesAllowed({ runId: run.id });
    if (!canSend()) throw new ToolInputError({ message: 'External sends are unavailable in this run.' });
    const { target, prepared } = await sendTarget({ messaging, files }, { channel, ids, runId: run.id });
    const approval = await (prepared.length ? approveFileSend : approveSend)({ context: { run, signal, onApprovalStateChange: options?.onApprovalStateChange }, request: {
      remoteName: 'message.send', arguments: approvalArguments({ target, text, prepared }), destructive: true,
      approvalSubject: messageSubject('messaging.send', { channel, target, text, prepared }),
    } });
    if (!approval.confirmed) return { status: unapprovedSendStatus(approval.result) };
    if (!canSend()) return { status: 'not_sent' };
    return sendWithFiles({ messaging, files, report }, { channel, pairingId: target.peer.id, text, prepared, signal, canSend });
  };
}

export function bindMessageTools(ports: SendPorts) {
  const { messaging } = ports;
  return [command({
    id: 'messaging.send', approvalCopy: { title: 'Send this message?', summary: 'Sends it to your paired recipient. A sent message cannot be taken back.', actionVerb: 'Send' }, input: sendInput, risk: 'external', handlesApproval: true, background: true, output: jsonOutput,
    description: 'Send a text message, optionally with Library files, to the paired recipient on an enabled messaging channel after owner approval.\nUse when: Delivering a message to the user\'s paired phone or chat channel (for example Telegram) using a plugin ID from messaging.connections.\nDon\'t use when: Checking delivery status of a message already sent — use messaging.receipt instead; showing a local desktop bell alert — use notification.test instead.\nArguments: channel (required plugin ID from messaging.connections) and text (required non-empty string, max 512 chars, no NUL characters); optional files (1 to 3 Library item IDs, PDF, CSV or PNG up to 256 KB each, shared with the assistant or attached to this chat; only channels that support files, such as Telegram and WhatsApp).\nReturns: Object with status ("sent" or provider confirmation, "declined", "not_sent", "unknown", or "rate_limited") and optional messageId (use with messaging.receipt), where status and messageId describe the text; with files, a files array of {name, status} and, when a part was not delivered, a note saying which parts arrived. Treat status "unknown" as possibly sent and do not retry.\nSide effects: Prompts the owner for approval, transmits an external message to the paired recipient if approved, and persists the delivery receipt.\nFails when: Refuses the whole message, sending nothing, if the channel cannot send files or a file is private, unavailable, the wrong type or too big; throws CommandRefusal with code INPUT on invalid channel/text/files, ToolInputError if external sends are disallowed in this run or the channel is not enabled/connected/paired, or UNAVAILABLE if disabled.\nKeywords: send message, text phone, send telegram, message paired chat, send file, attachment. Examples: "Send that PDF to my phone"; "Send a message to my phone saying the report is ready"; "Text my paired Telegram chat with a quick summary".',
    apply: bindSendMessage(ports),
  }), command({
    id: 'messaging.receipt', input: statusInput, risk: 'read', background: true, output: jsonOutput,
    description: 'Look up the latest delivery receipt for a previously approved messaging.send call.\nUse when: Checking whether a sent message was delivered or what state was recorded for a returned messageId.\nDon\'t use when: Sending a new message — use messaging.send instead; checking overall channel connection health — use messaging.connections or messaging.status instead.\nArguments: channel (required messaging plugin ID) and messageId (required string, 1-128 chars; returned by messaging.send).\nReturns: Stored delivery receipt object for the paired recipient and messageId, or { state: "unavailable" } if none is found or the channel is not paired.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid arguments or outside a chat run, or UNAVAILABLE if disabled.\nKeywords: message receipt, delivery status, did message send, check sent text. Examples: "Check if my last message to my phone was delivered"; "Look up the delivery receipt for that message".',
    apply: ({ channel, messageId }, caller) => {
      chatRun(caller);
      return messaging.receipt({ id: channel, messageId });
    },
  })];
}
