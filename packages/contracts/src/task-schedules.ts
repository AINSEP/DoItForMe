import type { DeliveryStatus } from './notification-route.ts';
import type { Run, Schedule, ScheduleInput } from '@difm/scheduler';
import { browserAccessInput } from './browser-access.js';
import { scheduleApprovalActions } from './schedule-approvals.js';
import { recipeListInput, recipePreviewInput, recipeProvenance, type RecipeProvenance, type RecipeValues } from './task-recipes.ts';
import { z } from 'zod';
import { feedWatchJobInput } from './task-watches.ts';
import { notificationSeverity } from './notification-route.ts';
import { backgroundInput, runCursor, schedulePageSize, type BackgroundPreferences } from './task-schedule-values.ts';


export const scheduleChannel = 'difm:schedules:request';
export const scheduleChangedChannel = 'difm:schedules:changed';

export const allowOncePromptJobs = true;

const id = z.uuid();
const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u, 'Use 24-hour HH:mm (00:00–23:59).');
const timing = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('once'), at: z.number().int().min(1).max(8_640_000_000_000_000) }),
  z.strictObject({ kind: z.literal('cron'), expression: z.string().trim().min(1).max(180) }),
  z.strictObject({ kind: z.literal('hourly'), minute: z.number().int().min(0).max(59) }),
  z.strictObject({ kind: z.literal('daily'), time: clockTime }),
  z.strictObject({ kind: z.literal('weekdays'), time: clockTime }),
  z.strictObject({ kind: z.literal('weekly'), time: clockTime, weekday: z.number().int().min(0).max(6) }),
]);

export const chatRetentionInput = z.strictObject({ thresholdBytes: z.number().int().min(1).max(1_000_000_000_000) });
export const watchInput = z.strictObject({
  url: z.url({ protocol: /^https?$/u }).max(2048).refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }),
  format: z.literal('feed').optional(),
  reader: z.string().regex(/^[a-z0-9-]+\/[a-zA-Z0-9_.-]+$/u).max(150).optional(),
}).refine(({ reader, format }) => !reader || !format, 'Choose one feed reader.');

export const scheduledPromptInput = z.strictObject({
  engine: z.string().regex(/^[a-z0-9-]{1,80}$/u).optional(),
  model: z.string().trim().max(128).regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]*$/u).optional(),
  prompt: z.string().trim().min(1).max(3000), templateId: id.optional(),
  artifactKind: z.string().trim().min(1).max(80).optional(), watch: watchInput.optional(),
  skill: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u).max(80).optional(),
  browserAccess: browserAccessInput.optional().describe('Browser access for this job. Defaults to read-only. Full requires owner approval.'),
  documentTitle: z.string().trim().min(1).max(120).optional(),
}).refine(({ artifactKind, templateId }) => !artifactKind || templateId, 'Choose a task template for this draft kind.');

export const reminderInput = z.strictObject({ text: z.string().trim().min(1).max(1000) });
const delivery = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('desktop') }),
  z.strictObject({ kind: z.literal('channel'), id: z.string().regex(/^[a-z0-9-]{1,80}$/u), pairingId: z.uuid() }),
]);

const job = z.discriminatedUnion('handler', [
  z.strictObject({ kind: z.literal('model-free'), handler: z.literal('reminder'), input: reminderInput }),
  z.strictObject({ kind: z.literal('model-free'), handler: z.literal('chat-retention'), input: chatRetentionInput }),
  z.strictObject({ kind: z.literal('model-free'), handler: z.literal('watch-url'), input: watchInput }),
  z.strictObject({ kind: z.literal('model-free'), handler: z.literal('watch-feed'), input: feedWatchJobInput }),
  z.strictObject({ kind: z.literal('agent'), handler: z.literal('run-prompt'), input: scheduledPromptInput }),
]);
export const scheduleInput = z.strictObject({
  name: z.string().trim().min(1).max(120), timing, timezone: z.string().trim().min(1).max(100), enabled: z.boolean(), catchUp: z.boolean(), job, delivery: delivery.optional(),
  severity: notificationSeverity.optional(), recipe: recipeProvenance.optional(),
  limits: z.strictObject({ timeMs: z.number().int().min(1000).max(600_000), tokens: z.number().int().min(0).max(100_000), costMicros: z.literal(0) }),
}).refine(({ job, limits }) => job.kind === 'model-free' ? limits.tokens === 0 : limits.tokens > 0,
  'Set a positive token budget for prompt runs and zero for other schedules.')
  .refine(({ job, timing, delivery }) => job.handler === 'reminder'
    ? Boolean(delivery)
    // A prompt run can also run once ("top 3 stories on yahoo.com at noon tomorrow", owner 2026-12-09); watches and retention repeat.
    : (timing.kind !== 'once' || (allowOncePromptJobs && job.handler === 'run-prompt')) && (job.handler !== 'chat-retention' || !delivery),
  'Reminders need a delivery route. Only reminders and prompt runs can run once, and chat retention only writes to the run log.');

export const scheduleAction = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), offset: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(schedulePageSize).optional() }),
  z.strictObject({ action: z.literal('context') }),
  z.strictObject({ action: z.literal('pin'), id: z.string().min(1).max(120), pinned: z.boolean() }),
  z.strictObject({ action: z.literal('save'), id: id.optional(), input: scheduleInput }),
  z.strictObject({ action: z.literal('confirm'), id, browserAccess: browserAccessInput.optional() }),
  z.strictObject({ action: z.literal('dismiss'), id }),
  z.strictObject({ action: z.literal('pause'), id, paused: z.boolean() }),
  z.strictObject({ action: z.literal('run'), id }),
  z.strictObject({ action: z.literal('delete'), id }),
  z.strictObject({ action: z.literal('retry-delivery'), id }),
  backgroundInput.extend({ action: z.literal('background') }),
  z.strictObject({ action: z.literal('history'), id: id.optional(), before: z.number().int().min(1).optional() }),
  z.strictObject({ action: z.literal('open-run'), cursor: runCursor }),
  recipeListInput.extend({ action: z.literal('recipes') }),
  recipePreviewInput.extend({ action: z.literal('previewRecipe') }),
  ...scheduleApprovalActions,
]);

export type DesktopScheduleInput = z.output<typeof scheduleInput>;
export type DesktopSchedule = Omit<Schedule, keyof ScheduleInput> & DesktopScheduleInput;
export type FeedWatchSchedule = DesktopSchedule & { job: Extract<DesktopScheduleInput['job'], { handler: 'watch-feed' }> };
export type WatchList = { watches: FeedWatchSchedule[]; total: number };
// Lives here, not in task-recipes.ts, so the two contract files don't import each other.
export type RecipePreview = { previewId: string; recipe: RecipeProvenance; values: RecipeValues;
  input: DesktopScheduleInput; summary: string; warnings: string[] };
export type ScheduleProposal = { id: string; input: DesktopScheduleInput; recipeTitle?: string };
export type ScheduleDelivery = z.output<typeof delivery>;
export type ScheduleHistory = Run & { cursor: number; scheduleName: string;
  delivery?: { label: string; status: DeliveryStatus; attempts: number } };
export type ScheduleOverview = { schedules: DesktopSchedule[]; proposals: ScheduleProposal[]; total?: number };
export type ScheduleEngine = { id: string; name: string; models?: readonly { id: string; label: string }[] };
export type ScheduleContext = { timeZone?: string; recipeTitles?: Record<string, string>; templates: { id: string; title: string; type: string; artifacts: string[] }[];
  deliveryTargets: { id: string; pairingId: string; label: string }[]; background?: BackgroundPreferences;
  skills?: { name: string }[]; engines: ScheduleEngine[]; readers: { id: string; label: string }[]; chats: { id: string; title: string | null; pinned?: boolean }[] };

export interface SchedulesBridge {
  request: <T>(input: z.input<typeof scheduleAction>) => Promise<T>;
  onChanged: (input: { listener: () => void }) => () => void;
}
