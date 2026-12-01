import { z } from 'zod';
import { pluginId } from './plugins.ts';
import { taskCreateInput, type TaskStatus } from './tasks.ts';

export const maxTrackerBytes = 1024 * 1024;
export const maxTrackerRows = 500;

export const trackerPreviewInput = z.strictObject({ typeId: pluginId, markdown: z.string().min(1).max(maxTrackerBytes) });
export const trackerConfirmInput = z.strictObject({ token: z.uuid() });
export const trackerTask = z.object({ line: z.number().int().positive(), input: taskCreateInput, trackerStatus: z.string().max(15900) });
export type TrackerTask = z.output<typeof trackerTask>;
export type TrackerPreview = {
  token: string; ignored: number;
  rows: { line: number; title: string; trackerStatus: string; status: TaskStatus; duplicate: boolean }[];
};
export type TrackerResult = { imported: number; duplicates: number };
