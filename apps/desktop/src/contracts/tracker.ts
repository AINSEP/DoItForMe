import { z } from 'zod';
import { pluginId } from './plugins.ts';
import { taskCreateInput, type TaskStatus } from './tasks.ts';

export const maxTrackerBytes = 1024 * 1024;
export const maxTrackerRows = 500;

const libraryReference = z.string().regex(/^LIB:/u).refine((value) => z.uuid().safeParse(value.slice(4)).success, 'Use a LIB: reference with a UUID.');
export const trackerPreviewInput = z.union([
  z.strictObject({ typeId: pluginId, markdown: z.string().min(1).max(maxTrackerBytes) }),
  z.strictObject({ typeId: pluginId, reference: libraryReference }),
]);
export const trackerConfirmInput = z.strictObject({ token: z.uuid() });
export const trackerTask = z.object({ line: z.number().int().positive(), input: taskCreateInput, trackerStatus: z.string().max(15900) });
export type TrackerTask = z.output<typeof trackerTask>;
export type TrackerPreview = {
  token: string; ignored: number;
  rows: { line: number; title: string; trackerStatus: string; status: TaskStatus; duplicate: boolean }[];
};
export type TrackerResult = { imported: number; duplicates: number };
