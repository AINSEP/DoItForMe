import { z } from 'zod';
import type { Attempt, Receipt, Review } from '@difm/tasks';

export type TaskExecution = { attempt: Attempt | null; review: Review | null; receipts: Receipt[] };

export const taskExecutionChannel = 'difm:tasks:execute';

const target = { id: z.uuid() };
const reviewTarget = { ...target, approvalId: z.uuid() };
const edit = z.strictObject({ id: z.uuid(), content: z.string().trim().min(1).max(16_000) });
export const taskExecutionInput = z.discriminatedUnion('action', [
  z.strictObject({ ...target, action: z.literal('run') }),
  z.strictObject({ ...reviewTarget, action: z.literal('refresh') }),
  z.strictObject({ ...reviewTarget, action: z.literal('approve') }),
  z.strictObject({ ...reviewTarget, action: z.literal('reject') }),
  z.strictObject({ ...reviewTarget, action: z.literal('edit'), edits: z.array(edit).min(1).max(30) }),
]);
export type TaskExecutionInput = z.output<typeof taskExecutionInput>;
