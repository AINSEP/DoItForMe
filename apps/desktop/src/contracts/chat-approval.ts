import { SURFACE_EXCHANGE_ID_PARAM } from '@jini-ai/core';
import { z } from 'zod';

export const approvalTool = 'chat.answerApproval';
export const approvalUriPrefix = 'ui://difm/approval/';
export const approvalChannels = {
  answer: 'difm:chat:answer-approval',
  pending: 'difm:chat:pending-approval',
  changed: 'difm:chat:approval-changed',
} as const;

export const approvalDecision = z.strictObject({
  [SURFACE_EXCHANGE_ID_PARAM]: z.uuid(),
  decision: z.enum(['confirm', 'cancel', 'remember']),
});
export const approvalAnswer = z.strictObject({ conversationId: z.string().min(1).max(80), answer: approvalDecision });
export type ApprovalAnswer = z.infer<typeof approvalAnswer>;
export type ApprovalNotice = { conversationId: string; messageId: string; cardId: string };

export function chatApprovalHref({ conversationId, messageId, cardId }: ApprovalNotice) {
  const query = new URLSearchParams({ conversation: conversationId, message: messageId, approval: cardId });
  return `#/chat?${query}`;
}
