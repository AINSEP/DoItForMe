import { SURFACE_DISMISSED_PARAM, SURFACE_EXCHANGE_ID_PARAM, SURFACE_TYPED_ANSWER_PARAM } from '@jini-ai/core';
import { z } from 'zod';

export const approvalTool = 'chat.answerApproval';
export const approvalUriPrefix = 'ui://difm/approval/';
export const approvalChannels = {
  answer: 'difm:chat:answer-approval',
  pending: 'difm:chat:pending-approval',
  changed: 'difm:chat:approval-changed',
} as const;

const exchange = z.strictObject({ [SURFACE_EXCHANGE_ID_PARAM]: z.uuid() });
export const approvalDecision = z.union([exchange.extend({
  decision: z.enum(['confirm', 'cancel', 'remember']),
}), exchange.extend({ choice: z.string().min(1).max(120) }),
exchange.extend({ [SURFACE_TYPED_ANSWER_PARAM]: z.string().trim().min(1).max(300) }),
exchange.extend({ [SURFACE_DISMISSED_PARAM]: z.literal(true) })]);
export const approvalAnswer = z.strictObject({ conversationId: z.string().min(1).max(80), answer: approvalDecision });
export type ApprovalAnswer = z.infer<typeof approvalAnswer>;
export type ApprovalNotice = { conversationId: string; messageId: string; cardId: string };

export function chatApprovalHref({ conversationId, messageId, cardId }: ApprovalNotice) {
  const query = new URLSearchParams({ conversation: conversationId, message: messageId, approval: cardId });
  return `#/chat?${query}`;
}
