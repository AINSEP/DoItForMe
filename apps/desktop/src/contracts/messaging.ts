import type { MessagingStatus } from '@difm/messaging';
import { z } from 'zod';

export const messagingChannel = 'difm:messaging:request';

export const messagingRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('status') }),
  z.strictObject({ action: z.literal('connect'), token: z.string().trim().min(1).max(120) }),
  z.strictObject({ action: z.literal('pair') }),
  z.strictObject({ action: z.literal('unpair') }),
  z.strictObject({ action: z.literal('disconnect') }),
]);

export type MessagingRequest = z.input<typeof messagingRequest>;
export type MessagingSettings = MessagingStatus & { pollingProblem: string | null };

export interface MessagingBridge {
  request(input: MessagingRequest): Promise<MessagingSettings>;
}

export function reviewReference({ id }: { id: string }) {
  return id.replaceAll('-', '').slice(0, 12).toUpperCase();
}
