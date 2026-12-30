import { SURFACE_DISMISSED_PARAM, SURFACE_EXCHANGE_ID_PARAM, SURFACE_TYPED_ANSWER_PARAM } from '@jini-ai/core';
import { browserAccessInput } from './browser-access.js';
import { z } from 'zod';

export const approvalFormMeta = 'difm/approval-question-form';
export const approvalTool = 'chat.answerApproval';
export const approvalUriPrefix = 'ui://difm/approval/';
/** Time to answer a DIFM approval prompt. */
// One human review window for desktop cards and AG-UI interrupts.
export const approvalLifetimeMs = 120_000;
export const approvalChannels = {
  answer: 'difm:chat:answer-approval',
  pending: 'difm:chat:pending-approval',
  changed: 'difm:chat:approval-changed',
} as const;

const exchange = z.strictObject({ [SURFACE_EXCHANGE_ID_PARAM]: z.uuid() });
export const approvalPlan = z.strictObject({ actions: z.array(z.strictObject({
  tool: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.-]{1,160}$/u),
  label: z.string().trim().min(1).max(300).optional(),
  target: z.record(z.string(), z.json()),
  recommended: z.boolean(),
  reason: z.string().trim().min(1).max(180).optional(),
})).min(1).max(12) }).refine(({ actions }) => actions.every((item) => item.recommended || item.reason),
  { message: 'Include a short reason for each action you do not recommend.' });
export type ApprovalPlan = z.output<typeof approvalPlan>;

export const approvalDecision = z.union([exchange.extend({
  decision: z.enum(['confirm', 'cancel', 'remember', 'retry']),
}), exchange.extend({ selected: z.array(z.string().regex(/^action-[0-9]+$/u)).max(12) }),
exchange.extend({ browserAccess: browserAccessInput }),
exchange.extend({ choice: z.string().min(1).max(120) }),
exchange.extend({ [SURFACE_TYPED_ANSWER_PARAM]: z.string().trim().min(1).max(300) }),
exchange.extend({ [SURFACE_DISMISSED_PARAM]: z.literal(true) })]);
export const approvalAnswer = z.strictObject({ conversationId: z.string().min(1).max(80), answer: approvalDecision });
export type ApprovalAnswer = z.infer<typeof approvalAnswer>;
export type ApprovalNotice = { conversationId: string; messageId: string; cardId: string; expired?: boolean };
/** The first waiting card, with every waiting card when more than one chat has one. */
export type PendingApproval = ApprovalNotice & { waiting?: ApprovalNotice[] };

export function chatApprovalHref({ conversationId, messageId, cardId }: ApprovalNotice) {
  const query = new URLSearchParams({ conversation: conversationId, message: messageId, approval: cardId });
  return `#/chat?${query}`;
}
