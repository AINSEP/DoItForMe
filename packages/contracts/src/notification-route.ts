import { z } from 'zod';

export const notificationChannel = 'difm:notifications:request';
export const notificationsChangedChannel = 'difm:notifications:changed';

// Jini's notification types live in a Node-only entry, which contracts may not import. The store
// adapter passes these shapes to Jini, so the type check fails if they drift apart.
export const notificationSeverity = z.enum(['critical', 'high', 'normal', 'low']);
export interface NotificationEvent {
  id: string;
  name: string;
  at: number;
  title: string;
  body: string;
  severity: z.output<typeof notificationSeverity>;
}
export type DeliveryStatus = 'pending' | 'leased' | 'dispatching' | 'delivered' | 'denied' | 'failed' | 'uncertain' | 'cancelled';
export type NotificationEntry<E> = { event: E; readAt: number | null; status: DeliveryStatus; attempts: number };
export type NotificationTarget = { kind: 'task'; id: string } | { kind: 'schedule-run'; cursor: number } | { kind: 'inbox' };

export function notificationHash({ target }: { target: Exclude<NotificationTarget, { kind: 'inbox' }> }) {
  if (target.kind === 'task') return `#/tasks?task=${encodeURIComponent(target.id)}`;
  return `#/schedules?run=${target.cursor}`;
}
