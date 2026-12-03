import { z } from 'zod';

export const backgroundInput = z.strictObject({ keepRunning: z.boolean(), startAtLogin: z.boolean() });
export type BackgroundChange = z.output<typeof backgroundInput>;
export type BackgroundPreferences = BackgroundChange & { loginSupported: boolean };

export const schedulePageSize = 14;
export const runCursor = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1);
