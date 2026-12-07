import type { DatabaseSync } from 'node:sqlite';
import { chatApprovalHref, phoneRunHash, redactSecrets, actionItemHref, todoTypeId, type ApprovalNotice, type DashboardItem } from '@difm/contracts';
import { liveRecord } from '@difm/admin/adapters';
import type { AdminFailure, DashboardPorts } from '@difm/admin';
import { calendarHash } from '../../../features/calendar/contracts/index.ts';
import type { registerCalendar } from '../../../features/calendar/main/index.ts';
import type { DesktopNotesWiring } from './notes-office.ts';
import type { createDesktopNotifications } from '../../notifications-wiring.ts';
import { filterTasks } from '../../tasks/records.ts';
import type { TaskService } from '../../tasks/service.ts';

const dayMs = 24 * 60 * 60_000;
const safeText = (input: string, length: number) => redactSecrets({ input }).slice(0, length);

function bindRecords({ db, chatDb }: { db: DatabaseSync; chatDb: DatabaseSync }) {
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

function bindCalendar(calendar: ReturnType<typeof registerCalendar>, report?: AdminFailure) {
  let refresh: { key: string; startedAt: number; pending: Promise<unknown> } | undefined;
  return async (bounds: Parameters<DashboardPorts['calendar']>[0], now: number) => {
    const key = JSON.stringify(bounds);
    if (!refresh || refresh.key !== key || now - refresh.startedAt >= 60_000) {
      const pending = calendar.refresh(bounds, AbortSignal.timeout(5_000)).catch((error: unknown) => { report?.({ operation: 'admin.dashboard.calendar', error }); });
      refresh = { key, startedAt: now, pending };
    }
    await refresh.pending;
    const { entries, sync } = calendar.read(bounds);
    return { sync, entries: entries.filter((entry) => entry.source === 'google' || entry.source === 'task') };
  };
}

function bindApprovals({ actionItems, pendingChat }: Pick<DashboardSources, 'actionItems' | 'pendingChat'>) {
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


type DashboardSources = {
  db: DatabaseSync; chatDb: DatabaseSync; tasks: TaskService; actionItems: DesktopNotesWiring['actionItems'];
  pendingChat: () => (ApprovalNotice & { title: string }) | undefined;
  notifications: ReturnType<typeof createDesktopNotifications>; calendar: ReturnType<typeof registerCalendar>; report?: AdminFailure;
};

export function bindAdminDashboard(sources: DashboardSources): DashboardPorts {
  return { records: bindRecords(sources), tasks: () => sources.tasks.list({}),
    openTodos: (tasks) => filterTasks(tasks.filter(({ typeId }) => typeId === todoTypeId), { status: 'open', sort: 'due-asc' }),
    approvals: bindApprovals(sources), calendar: bindCalendar(sources.calendar, sources.report),
    notifications: sources.notifications.dashboard, calendarHref: calendarHash };
}
