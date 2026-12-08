import { z } from 'zod';

export const watchUrl = z.url({ protocol: /^https?$/u }).max(2048)
  .refine((value) => { const url = new URL(value); return !url.username && !url.password; }, 'Use an HTTP or HTTPS URL without credentials.');

export const feedSource = z.strictObject({ url: watchUrl, fallbackUrls: z.array(watchUrl).max(3).optional() });
export const watchIntervals = [5, 10, 15, 20, 30, 60, 120, 180, 240, 360, 720, 1440] as const;
export const watchSeverity = z.enum(['normal', 'urgent']);
export const feedWatchJobInput = feedSource.extend({
  keywords: z.array(z.string().trim().min(1).max(100)).max(12).optional(),
  everyMinutes: z.literal(watchIntervals),
  top: z.number().int().min(1).max(10).optional(),
});
export const newWatch = feedWatchJobInput.extend({
  name: z.string().trim().min(1).max(120).optional(),
  severity: watchSeverity.optional(),
});
export const createWatch = newWatch.extend({ runNow: z.boolean().optional() });
export const watchId = z.strictObject({ id: z.uuid() });
export const updateWatch = newWatch.partial().extend(watchId.shape);
export const pauseWatch = watchId.extend({ paused: z.boolean() });
export const listWatches = z.strictObject({
  offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export type FeedWatchInput = z.output<typeof feedWatchJobInput>;
export type NewWatch = z.input<typeof newWatch>;
export type WatchPost = { title: string; url?: string };
