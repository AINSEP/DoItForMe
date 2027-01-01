import { z } from 'zod';
import { dashboardInput, dashboardLimit, inboxStatuses, redactSecrets, taskHash, type DashboardItem, type DashboardSummary, type Task } from '@difm/contracts';
import type { AdminCaller } from './ports.ts';
import { dashboardDay } from './dashboard-day.ts';

type Section = { count: number; items: DashboardItem[] };
export type DashboardBounds = { start: string; end: string; timeZone: string };
type CalendarRow =
  | { source: 'event'; id: string; eventId: string; title: string; start: string; allDay: boolean }
  | { source: 'task'; taskId: string; title: string };

export type DashboardPorts = {
  records: { canOpenSigning: (id: string) => boolean; runs: (now: number, limit: number) => Section;
    signing: (limit: number) => Section; phone: (now: number, limit: number) => Section };
  tasks: () => Task[];
  openTodos: (tasks: Task[], timeZone: string) => Task[];
  /** A task title as the assistant may see it; text from outside the app is left out. */
  assistantTitle: (task: { id: string; title: string }) => string;
  calendar: (bounds: DashboardBounds, now: number) => Promise<{ entries: CalendarRow[]; sync: DashboardSummary['calendar']['sync'] }>;
  calendarHref: (date: string, id: string) => string;
  notifications: (limit: number, actor: AdminCaller['actor']) => DashboardSummary['notifications'];
  approvals: (limit: number, actor: AdminCaller['actor']) => DashboardSummary['approvals'];
};
const safeText = (input: string, length: number) => redactSecrets({ input }).slice(0, length);

function taskItem({ id, title, fields, status }: Task, inbox = false): DashboardItem {
  const date = fields['due-date'];
  return { id, title: safeText(title, 240), kind: 'task', href: taskHash({ id, inbox }), status,
    date: z.iso.date().safeParse(date).data };
}

function take(items: DashboardItem[], limit: number) {
  return { count: items.length, items: items.slice(0, limit) };
}

// Only shown rows are redacted: an overdue list can hold thousands and the page refreshes every minute.
function takeTasks(tasks: Task[], limit: number) {
  return { count: tasks.length, items: tasks.slice(0, limit).map((task) => taskItem(task)) };
}

export function bindDashboardSummary(ports: DashboardPorts, now: () => number) {
  const { notifications, approvals, records } = ports;
  return async ({ limit = dashboardLimit }: z.infer<typeof dashboardInput>, caller: AdminCaller): Promise<DashboardSummary> => {
    const at = now();
    const { date, timeZone, bounds } = dashboardDay(at, caller.timeZone);
    const calendar = await ports.calendar(bounds, at);
    caller.signal?.throwIfAborted();
    const title = (task: { id: string; title: string }) => caller.actor === 'agent' ? ports.assistantTitle(task) : task.title;
    const tasks = ports.tasks().map((task) => ({ ...task, title: title(task) }));
    const todos = ports.openTodos(tasks, timeZone);
    const overdue = todos.filter(({ fields }) => z.iso.date().safeParse(fields['due-date']).success && fields['due-date']! < date);
    const dueToday = todos.filter(({ fields }) => fields['due-date'] === date);
    const events = calendar.entries.filter((entry) => entry.source === 'event').sort((a, b) => a.start.localeCompare(b.start));
    const calendarTasks = calendar.entries.filter((entry) => entry.source === 'task');
    const calendarItems: DashboardItem[] = events.map(({ id, eventId, title, start, allDay }) => ({
      id, eventId, title: safeText(title, 240), kind: 'calendar-event', href: ports.calendarHref(date, id), date,
      allDay, ...(!allDay && { at: Date.parse(start) }),
    }));
    calendarItems.push(...calendarTasks.map((entry): DashboardItem => ({ id: entry.taskId,
      title: safeText(title({ id: entry.taskId, title: entry.title }), 240), kind: 'task', href: taskHash({ id: entry.taskId }) })));
    const inbox = tasks.filter(({ status }) => inboxStatuses.includes(status));
    const phone = records.phone(at, limit);
    const waiting = [...inbox.slice(0, limit).map((task) => ({ ...taskItem(task, true), at: Date.parse(task.updatedAt) })), ...phone.items]
      .sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, limit);
    return {
      date, timeZone, notifications: notifications(limit, caller.actor), approvals: approvals(limit, caller.actor),
      todos: { overdue: takeTasks(overdue, limit), dueToday: takeTasks(dueToday, limit) },
      calendar: { ...take(calendarItems, limit), events: events.length, tasks: calendarTasks.length, sync: calendar.sync },
      schedules: records.runs(at, limit), signing: records.signing(limit),
      inbox: { count: inbox.length + phone.count, tasks: inbox.length, phone: phone.count, items: waiting },
    };
  };
}
