import { z } from 'zod';
import type { taskCreateInput, TaskStatus } from './tasks.ts';

export const jobApplicationTypeId = 'job-application';
export const maxTrackerBytes = 1024 * 1024;
export const maxTrackerRows = 500;

export const trackerPreviewInput = z.strictObject({ markdown: z.string().min(1).max(maxTrackerBytes) });
export const trackerConfirmInput = z.strictObject({ token: z.uuid() });
export type TrackerTask = { line: number; input: z.infer<typeof taskCreateInput>; trackerStatus: string };
export type TrackerPreview = {
  token: string; ignored: number;
  rows: { line: number; company: string; role: string; trackerStatus: string; status: TaskStatus; duplicate: boolean }[];
};
export type TrackerResult = { imported: number; duplicates: number };
