import { z } from 'zod';
import { pluginId } from './plugin-id.ts';
import { taskCreateInput } from './task-records.ts';
import type { TaskStatus } from './tasks.ts';

export const maxTrackerBytes = 1024 * 1024;
export const maxTrackerRows = 500;

const libraryReference = z.string().regex(/^LIB:/u).refine((value) => z.uuid().safeParse(value.slice(4)).success, 'Use a LIB: reference with a UUID.');
export type TrackerSource = { markdown: string } | { csv: string };
export function trackerSource(name: string, mime: string, text: string): TrackerSource {
  return /\.csv$/iu.test(name) || mime === 'text/csv' ? { csv: text } : { markdown: text };
}

export const trackerPreviewInput = z.union([
  z.strictObject({ typeId: pluginId, markdown: z.string().min(1).max(maxTrackerBytes) }),
  z.strictObject({ typeId: pluginId, csv: z.string().min(1).max(maxTrackerBytes) }),
  z.strictObject({ typeId: pluginId, reference: libraryReference }),
]);
// The in-app AI receives the preview id as previewId: results returned to it redact any field named token.
export const trackerConfirmInput = z.union([z.strictObject({ token: z.uuid() }), z.strictObject({ previewId: z.uuid() })]);
export const trackerTask = z.object({ line: z.number().int().positive(), input: taskCreateInput, trackerStatus: z.string().max(15900) });
export type TrackerTask = z.output<typeof trackerTask>;
export type IgnoredImportCell = { line: number; column: string; value: string };
export type TrackerPreview = {
  ignoredCells?: IgnoredImportCell[];
  token: string; ignored: number; unknownColumns?: string[];
  rows: { line: number; title: string; trackerStatus: string; status: TaskStatus; duplicate: boolean }[];
};
export type TrackerResult = { imported: number; duplicates: number };
