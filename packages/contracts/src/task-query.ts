import { z } from 'zod';
import { taskListInput, taskStatus } from './tasks.ts';

export const workspaceTimeZone = z.string().max(80).refine((timeZone) => {
  try { new Intl.DateTimeFormat('en', { timeZone }); return true; }
  catch (error) { if (error instanceof RangeError) return false; throw error; }
}, 'Use a valid time zone such as America/Los_Angeles.');

export const taskQueryInput = taskListInput.extend({
  status: z.enum([...taskStatus.options, 'open']).optional().describe('An exact status, or open to exclude done, skipped and submitted tasks.'),
  readiness: z.enum(['ready', 'waiting']).optional().describe('Filter by whether all prerequisite tasks are done.'),
  timeZone: workspaceTimeZone.optional(),
});
export type TaskQuery = z.infer<typeof taskQueryInput>;
