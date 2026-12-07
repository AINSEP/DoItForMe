import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { dashboardInput, dashboardLimit, dashboardPage, dashboardSummary, type DashboardItem, type DashboardSummary } from '../contracts/dashboard.ts';
import { chatApprovalHref, type ApprovalNotice } from '../contracts/chat-approval.ts';
import { notificationHash } from '../contracts/notifications.ts';
import { phoneRunHash } from '../contracts/phone-runs.ts';
import { redactSecrets } from '../contracts/redaction.ts';
import { inboxStatuses, todoTypeId, type Task } from '../contracts/tasks.ts';
import { calendarHash, type Bounds } from '../features/calendar/contracts/index.ts';
import type { calendarData } from '../features/calendar/main/data.ts';
import { actionItemHref, taskHash } from '../features/tasks-run/contracts/index.ts';
import type { DesktopNotesWiring } from './composition/bridges/notes-office.ts';
import type { createDesktopNotifications } from './notifications-wiring.ts';
import { emptyInput } from './commands/actions.ts';
import { command, type CommandCaller, type DesktopCommands } from './commands/service.ts';
import { dashboardDay } from './dashboard-day.ts';
import { filterTasks } from './tasks/records.ts';
import type { TaskService } from './tasks/service.ts';
import { liveRecord } from './trash/service.ts';

const dayMs = 24 * 60 * 60_000;
const safeText = (input: string, length: number) => redactSecrets({ input }).slice(0, length);

type Ports = {
  db: DatabaseSync; chatDb: DatabaseSync; tasks: TaskService; actionItems: DesktopNotesWiring['actionItems'];
  pendingChat: () => (ApprovalNotice & { title: string }) | undefined;
  notifications: ReturnType<typeof createDesktopNotifications>; calendar: ReturnType<typeof calendarData>;
};

function taskItem({ id, title, fields, status }: Task, inbox = false): DashboardItem {
  const date = fields['due-date'];
  return { id, title: safeText(title, 240), kind: 'task', href: taskHash({ id, inbox }), status,
    date: z.iso.date().safeParse(date).data };
}

function take(items: DashboardItem[], limit: number) {
  return { count: items.length, items: items.slice(0, limit) };
}

function bindRecords({ db, chatDb }: Pick<Ports, 'db' | 'chatDb'>) {
  const runs = db.prepare(`SELECT r.id, r.sequence AS cursor, r.schedule_name AS title, r.finished_at AS at,
    r.summary AS detail, count(*) OVER () AS total FROM scheduler_runs r
    WHERE r.finished_at > ? AND r.finished_at <= ? AND r.status IN ('failed','limited','interrupted')
      AND ${liveRecord('schedule', 'r.schedule_id')}
    ORDER BY r.finished_at DESC, r.sequence DESC LIMIT ?`);
  const signable = `
    FROM pdf_signing_drafts d JOIN library_items l ON l.id = d.source_id
    WHERE json_array_length(d.data, '$.fields') > 0 AND json_extract(d.data, '$.signedCopy') IS NULL
      AND ${liveRecord('library', 'l.id')}`;
  const signing = db.prepare(`SELECT l.id, l.name AS title, count(*) OVER () AS total ${signable} ORDER BY d.rowid DESC LIMIT ?`);
  const signingById = db.prepare(`SELECT l.id ${signable} AND l.id = ?`);
  const phone = chatDb.prepare(`SELECT id, title, at, count(*) OVER () AS total FROM phone_runs
    WHERE EXISTS (SELECT 1 FROM phone_reviews WHERE runId = phone_runs.id AND state = 'pending' AND expiresAt > ?)
    ORDER BY at DESC, id DESC LIMIT ?`);
  type SummaryRow = { id: string; title: string; total: number };
  return {
    canOpenSigning: (id: string) => Boolean(signingById.get(id)),
    runs: (now: number, limit: number) => {
      const rows = runs.all(now - dayMs, now, limit) as (SummaryRow & { at: number; cursor: number; detail: string })[];
      return { count: rows[0]?.total ?? 0, items: rows.map(({ id, title, at, cursor, detail }): DashboardItem =>
        ({ id, title: safeText(title, 240), at, cursor, detail: safeText(detail, 400), kind: 'schedule-run', href: '#/schedules?run=' + cursor })) };
    },
    signing: (limit: number) => {
      const rows = signing.all(limit) as SummaryRow[];
      return { count: rows[0]?.total ?? 0, items: rows.map(({ id, title }): DashboardItem =>
        ({ id, title: safeText(title, 240), kind: 'pdf-signing', href: `#/pdfs/${id}/sign` })) };
    },
    phone: (now: number, limit: number) => {
      const rows = phone.all(now, limit) as (SummaryRow & { at: number })[];
      return { count: rows[0]?.total ?? 0, items: rows.map(({ id, title, at }): DashboardItem =>
        ({ id, title: safeText(title, 240), at, kind: 'phone-run', href: phoneRunHash(id) })) };
    },
  };
}

function bindCalendar(calendar: Ports['calendar']) {
  let refresh: { key: string; startedAt: number; pending: Promise<unknown> } | undefined;
  return async (bounds: Bounds, now: number) => {
    const key = JSON.stringify(bounds);
    if (!refresh || refresh.key !== key || now - refresh.startedAt >= 60_000) {
      const pending = calendar.refresh(bounds, AbortSignal.timeout(5_000)).catch(() => undefined);
      refresh = { key, startedAt: now, pending };
    }
    await refresh.pending;
    return calendar.read(bounds);
  };
}

function bindNotifications(notifications: Ports['notifications']) {
  return (limit: number) => {
    const { critical, high, events } = notifications.service.urgent({ channel: 'desktop', limit });
    const items = events.map(({ id, title, body, at, severity, target }): DashboardItem => ({
      id, title: safeText(title, 240), detail: safeText(body, 400), at, severity, kind: 'notification',
      href: target.kind === 'inbox' ? '#/dashboard?notification=' + encodeURIComponent(id) : notificationHash({ target }),
    }));
    return { count: critical + high, critical, high, items };
  };
}

function bindApprovals({ actionItems, pendingChat }: Pick<Ports, 'actionItems' | 'pendingChat'>) {
  return (limit: number) => {
    const pending = pendingChat();
    const items: DashboardItem[] = pending ? [{ id: pending.cardId, title: safeText(pending.title, 240),
      kind: 'chat-approval', href: chatApprovalHref(pending) }] : [];
    const chat = items.length;
    const proposals = actionItems.enabled() ? actionItems.review.listPage({}) : { items: [], total: 0 };
    items.push(...proposals.items.map(({ id, title }): DashboardItem =>
      ({ id, title: safeText(title, 240), kind: 'action-item', href: actionItemHref(id) })));
    return { count: chat + proposals.total, chat, actionItems: proposals.total, items: items.slice(0, limit) };
  };
}

function bindSummary(ports: Ports, records: ReturnType<typeof bindRecords>) {
  const notifications = bindNotifications(ports.notifications);
  const approvals = bindApprovals(ports);
  const readCalendar = bindCalendar(ports.calendar);
  return async ({ limit = dashboardLimit }: z.infer<typeof dashboardInput>, caller: CommandCaller): Promise<DashboardSummary> => {
    const now = Date.now();
    const { date, timeZone, bounds } = dashboardDay(now, caller.timeZone);
    const calendar = await readCalendar(bounds, now);
    caller.signal?.throwIfAborted();
    const tasks = ports.tasks.list({});
    const todos = filterTasks(tasks.filter(({ typeId }) => typeId === todoTypeId), { status: 'open', sort: 'due-asc' });
    const overdue = todos.filter(({ fields }) => z.iso.date().safeParse(fields['due-date']).success && fields['due-date']! < date);
    const dueToday = todos.filter(({ fields }) => fields['due-date'] === date);
    const events = calendar.entries.filter((entry) => entry.source === 'google').sort((a, b) => a.start.localeCompare(b.start));
    const calendarTasks = calendar.entries.filter((entry) => entry.source === 'task');
    const calendarItems: DashboardItem[] = events.map(({ id, eventId, title, start, allDay }) => ({
      id, eventId, title: safeText(title, 240), kind: 'calendar-event', href: calendarHash(date, id), date,
      allDay, ...(!allDay && { at: Date.parse(start) }),
    }));
    calendarItems.push(...calendarTasks.map(({ taskId, title }): DashboardItem =>
      ({ id: taskId, title: safeText(title, 240), kind: 'task', href: taskHash({ id: taskId }) })));
    const inbox = tasks.filter(({ status }) => inboxStatuses.includes(status));
    const phone = records.phone(now, limit);
    const waiting = [...inbox.slice(0, limit).map((task) => ({ ...taskItem(task, true), at: Date.parse(task.updatedAt) })), ...phone.items]
      .sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, limit);
    return {
      date, timeZone, notifications: notifications(limit), approvals: approvals(limit),
      todos: { overdue: take(overdue.map((task) => taskItem(task)), limit), dueToday: take(dueToday.map((task) => taskItem(task)), limit) },
      calendar: { ...take(calendarItems, limit), events: events.length, tasks: calendarTasks.length, sync: calendar.sync },
      schedules: records.runs(now, limit), signing: records.signing(limit),
      inbox: { count: inbox.length + phone.count, tasks: inbox.length, phone: phone.count, items: waiting },
    };
  };
}

export function registerDashboard({ commands, ...ports }: Ports & { commands: DesktopCommands }) {
  const records = bindRecords(ports);
  commands.registry.register(command({
    id: 'dashboard.get', input: dashboardInput, output: dashboardSummary, risk: 'read',
    description: 'Read the Dashboard with full counts and up to limit items per section. Critical unread notifications appear first. Use notification.open or notification.read by ID, chat.openPendingApproval by card ID, actionItems.inspect or actionItems.decide for proposals, task.open or task.update for tasks (change fields.due-date to reschedule), calendar.open with date and entry ID for events, schedule.openRun by cursor, dashboard.openSigning by PDF ID, and phone.open by run ID.',
    apply: bindSummary(ports, records),
  }));
  commands.registry.register(command({
    id: 'dashboard.open', input: emptyInput, output: z.null(), risk: 'local-reversible',
    description: 'Open the Dashboard with urgent notifications, approvals, due work and the inbox.',
    apply: (_, caller) => {
      if (caller.chatScope?.openPage) caller.chatScope.openPage(dashboardPage);
      else commands.navigate({ page: dashboardPage });
      return null;
    },
  }));
  commands.registry.register(command({
    id: 'dashboard.openSigning', input: z.strictObject({ id: z.uuid() }), output: z.null(), risk: 'local-reversible',
    description: 'Open the signing workspace for an unfinished PDF draft listed by dashboard.get. Use the active PDF signing commands after opening it.',
    apply: ({ id }, caller) => {
      if (!records.canOpenSigning(id)) throw new Error('This signing draft is unavailable.');
      const page = `pdfs/${id}/sign`;
      if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
      else commands.navigate({ page });
      return null;
    },
  }));
}
