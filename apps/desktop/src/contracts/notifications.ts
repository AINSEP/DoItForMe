import type { NotificationEntry, NotificationEvent } from '@difm/notifications';
import { notificationSeverities } from '@difm/notifications';
import { z } from 'zod';
import type { WatchPost } from './watches.ts';

export const notificationChannel = 'difm:notifications:request';
export const notificationsChangedChannel = 'difm:notifications:changed';

export const triggerLabels = {
  'task-waiting': 'Task waiting on you',
  'task-done': 'Task completed',
  'task-failed': 'Task failed',
  'schedule-finished': 'Schedule run finished',
  'approval-expiring': 'Approval expires soon',
} as const;
export type NotificationTrigger = keyof typeof triggerLabels;
export const notificationSeverity = z.enum(notificationSeverities);
export const notificationSeverityLabels = { critical: 'Critical', high: 'High', normal: 'Normal', low: 'Low' } as const;

const time = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u);
const preferences = z.strictObject({
  triggers: z.strictObject({
    'task-waiting': z.boolean(), 'task-done': z.boolean(), 'task-failed': z.boolean(),
    'schedule-finished': z.boolean(), 'approval-expiring': z.boolean(),
  }),
  quietHours: z.strictObject({ start: time, end: time })
    .refine(({ start, end }) => start !== end, 'Choose different start and end times.').nullable(),
});
export const notificationPreferenceUpdate = z.strictObject({
  triggers: preferences.shape.triggers.partial().optional(),
  quietHours: preferences.shape.quietHours.optional(),
});
export type DesktopNotificationPreferences = z.infer<typeof preferences>;

export type NotificationTarget = { kind: 'task'; id: string } | { kind: 'schedule-run'; cursor: number } | { kind: 'inbox' };
export type DesktopNotification = NotificationEvent & {
  name: NotificationTrigger;
  target: NotificationTarget;
  scheduleDelivery?: { label: string };
  watchPosts?: WatchPost[];
  bannerBody?: string;
  approval?: { id: string; expiresAt: number };
  messagingPairingId?: string;
  messagingPairingIds?: Record<string, string>;
  inboxOnly?: boolean;
};

export const notificationId = z.string().min(1).max(100);
const eventId = notificationId;
export const testNotificationInput = z.strictObject({
  title: z.string().trim().min(1).max(120).optional(),
  body: z.string().trim().min(1).max(2000).optional(),
});
export const notificationRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('inbox') }),
  z.strictObject({ action: z.literal('preferences') }),
  z.strictObject({ action: z.literal('save'), preferences: notificationPreferenceUpdate }),
  z.strictObject({ action: z.literal('read'), id: eventId.optional() }),
  z.strictObject({ action: z.literal('retry'), id: eventId }),
  z.strictObject({ action: z.literal('acknowledge'), token: z.uuid() }),
]);

export function notificationHash({ target }: { target: Exclude<NotificationTarget, { kind: 'inbox' }> }) {
  if (target.kind === 'task') return `#/tasks?task=${encodeURIComponent(target.id)}`;
  return `#/schedules?run=${target.cursor}`;
}

export type NotificationOpen = { token: string } & (
  { target: NotificationTarget; postUrl?: string } | { dismiss: true }
);
export type NotificationInbox = {
  entries: NotificationEntry<DesktopNotification>[];
  unread: number;
  open: NotificationOpen | null;
};
type Request = z.input<typeof notificationRequest>;
export type NotificationPermission = { host: 'electron' | 'browser'; supported: boolean; permission: 'unknown' | 'granted' | 'denied' | 'default'; settingsAvailable: boolean };
type Response = {
  inbox: NotificationInbox;
  preferences: DesktopNotificationPreferences;
  save: void;
  read: void;
  retry: void;
  acknowledge: void;
};

export interface NotificationsBridge {
  request: <R extends Request>(input: R) => Promise<Response[R['action']]>;
  onChanged: (input: { listener: () => void }) => () => void;
}
