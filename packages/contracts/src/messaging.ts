import { z } from 'zod';
import type { PluginCatalogs } from './plugin-i18n.ts';
import type { PluginChannel } from './messaging-channel.ts';
import { pluginId } from './plugin-id.ts';

export const messagingChannel = 'difm:messaging:request';

const channel = { id: pluginId };
export const messagingRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ ...channel, action: z.literal('status') }),
  z.strictObject({ ...channel, action: z.literal('connect'), credential: z.string().trim().min(1).max(4096) }),
  z.strictObject({ ...channel, action: z.literal('pair') }),
  z.strictObject({ ...channel, action: z.literal('unpair') }),
  z.strictObject({ ...channel, action: z.literal('disconnect') }),
]);

export type MessagingRequest = Exclude<z.input<typeof messagingRequest>, { action: 'list' }>;
export type MessagingAction = MessagingRequest extends infer R ? R extends MessagingRequest ? Omit<R, 'id'> : never : never;
export type MessagingStatus = { account: { label: string } | null; paired: boolean; challenge: { code: string; expiresAt: number } | null };
export type MessagingSettings = MessagingStatus & { pollingProblem: string | null; voiceProblem?: string | null };
export type MessagingChannelView = Omit<PluginChannel, 'server' | 'binding' | 'legacyAccounts' | 'webhook' |
  'attachments' | 'phoneTasks' | 'continuous' | 'replyResults' | 'allowPairedSenderAcrossChats'> & { id: string; name: string; i18n?: PluginCatalogs };

export interface MessagingBridge {
  list(): Promise<MessagingChannelView[]>;
  request(input: MessagingRequest): Promise<MessagingSettings>;
}

export function reviewReference({ id }: { id: string }) {
  return id.replaceAll('-', '').slice(0, 12).toUpperCase();
}

/** What a chat channel accepts as a file. The channel plugins enforce the same limits (at most 350,000 base64 characters). */
export const channelAttachmentTypes = ['application/pdf', 'text/csv', 'image/png'] as const;
export const maxChannelAttachmentBytes = 262_500;
export const maxMessageAttachments = 3;

/** A saved chat message. Saving one sends nothing; sending needs the approval card for this id and revision. */
export type MessageDraftState = 'draft' | 'sending' | 'sent' | 'unknown' | 'cancelled';
export type MessageDraftView = {
  id: string; channel: string; text: string; files: { id: string; name: string; type: string; size: number }[];
  revision: number; state: MessageDraftState; updatedAt: string;
};
