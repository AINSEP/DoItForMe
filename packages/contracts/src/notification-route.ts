import { z } from 'zod';
import { notificationSeverities } from '@difm/notifications/types';

export const notificationChannel = 'difm:notifications:request';
export const notificationsChangedChannel = 'difm:notifications:changed';

export const notificationSeverity = z.enum(notificationSeverities);
export type NotificationTarget = { kind: 'task'; id: string } | { kind: 'schedule-run'; cursor: number } | { kind: 'inbox' };

export function notificationHash({ target }: { target: Exclude<NotificationTarget, { kind: 'inbox' }> }) {
  if (target.kind === 'task') return `#/tasks?task=${encodeURIComponent(target.id)}`;
  return `#/schedules?run=${target.cursor}`;
}
