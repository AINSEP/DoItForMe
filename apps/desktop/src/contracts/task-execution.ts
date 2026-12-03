import { z } from 'zod';
import { taskRunInput, taskRunRefreshInput, taskRunReviewInput } from '../features/tasks-run/contracts/index.ts';
import type { Attempt, Receipt, Review } from '@difm/tasks';

export type TaskExecution = { attempt: Attempt | null; review: Review | null; receipts: Receipt[] };

export const taskExecutionChannel = 'difm:tasks:execute';

const [approve, reject, edit] = taskRunReviewInput.options;
export const taskExecutionInput = z.discriminatedUnion('action', [
  taskRunInput.extend({ action: z.literal('run') }),
  taskRunRefreshInput.extend({ action: z.literal('refresh') }),
  approve.omit({ decision: true }).extend({ action: z.literal('approve') }),
  reject.omit({ decision: true }).extend({ action: z.literal('reject') }),
  edit.omit({ decision: true }).extend({ action: z.literal('edit') }),
]);
export type TaskExecutionInput = z.output<typeof taskExecutionInput>;
