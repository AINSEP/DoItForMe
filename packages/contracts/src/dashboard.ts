import { z } from 'zod';
import { notificationSeverity } from './notification-route.ts';
import { taskStatus } from './tasks.ts';

export const dashboardPage = 'dashboard';
export const dashboardLimit = 5;
export const dashboardInput = z.strictObject({ limit: z.number().int().min(1).max(20).optional() });

const item = z.strictObject({
  id: z.string().min(1).max(1024),
  title: z.string().max(240),
  href: z.string().max(4096).regex(/^\/(?!\/)/u),
  kind: z.enum(['notification', 'chat-approval', 'action-item', 'task', 'calendar-event', 'schedule-run', 'pdf-signing', 'phone-run',
    'learned-memory', 'learned-skill']),
  detail: z.string().max(400).optional(),
  date: z.string().max(35).optional(),
  at: z.number().optional(),
  allDay: z.boolean().optional(),
  severity: notificationSeverity.optional(),
  status: taskStatus.optional(),
  cursor: z.number().int().positive().optional(),
  eventId: z.string().max(512).optional(),
});
const count = z.number().int().nonnegative();
const section = z.strictObject({ count, items: z.array(item).max(20) });
export const dashboardSummary = z.strictObject({
  date: z.iso.date(),
  timeZone: z.string().max(80),
  notifications: section.extend({ critical: count, high: count }),
  approvals: section.extend({ chat: count, actionItems: count, learned: count }),
  todos: z.strictObject({ overdue: section, dueToday: section }),
  calendar: section.extend({ events: count, tasks: count, sync: z.enum(['idle', 'ready', 'error']) }),
  schedules: section,
  signing: section,
  inbox: section.extend({ tasks: count, phone: count }),
});

export type DashboardItem = z.infer<typeof item>;
export type DashboardSummary = z.infer<typeof dashboardSummary>;

/**
 * Learned text can quote a web page or an email, so the assistant's copy of a row never carries it.
 * The row keeps its id, which `learning.get` reads.
 */
export function assistantDashboardItem(row: DashboardItem): DashboardItem {
  if (row.kind === 'learned-memory') return { ...row, title: 'Learned item' };
  return row.kind === 'learned-skill' ? { ...row, title: 'Learned skill' } : row;
}
