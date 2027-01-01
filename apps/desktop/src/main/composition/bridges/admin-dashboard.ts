import type { DatabaseSync } from 'node:sqlite';
import { assistantDashboardItem, chatApprovalHref, phoneRunHash, redactSecrets, actionItemHref, learningItemHref, todoTypeId,
  type ApprovalNotice, type DashboardItem } from '@difm/contracts';
import type { LearningEvent, LearningFeedPage } from '@difm/contracts/learning';
import { liveRecord } from '@difm/admin/adapters';
import type { AdminFailure, DashboardPorts } from '@difm/admin';
import { calendarHash } from '@difm/contracts/calendar';
import type { CalendarBinding } from '../slices/calendar.ts';
import type { DesktopNotesWiring } from './notes-office.ts';
import type { createDesktopNotifications } from './messaging-resources.ts';
import { filterTasks, taskDeadline } from '@difm/tasks';
import { assistantNotifications } from './assistant-tasks.ts';
import type { TaskService } from './tasks-persistence.ts';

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
        ({ id, title: safeText(title, 240), at, cursor, detail: safeText(detail, 400), kind: 'schedule-run', href: '/schedules?run=' + cursor })) };
    },
    signing: (limit: number) => {
      const rows = signing.all(limit) as SummaryRow[];
      return { count: rows[0]?.total ?? 0, items: rows.map(({ id, title }): DashboardItem =>
        ({ id, title: safeText(title, 240), kind: 'pdf-signing', href: `/pdfs/${id}/sign` })) };
    },
    phone: (now: number, limit: number) => {
      const rows = phone.all(now, limit) as (SummaryRow & { at: number })[];
      return { count: rows[0]?.total ?? 0, items: rows.map(({ id, title, at }): DashboardItem =>
        ({ id, title: safeText(title, 240), at, kind: 'phone-run', href: phoneRunHash(id) })) };
    },
  };
}

function bindCalendar(calendar: CalendarBinding | undefined): DashboardPorts['calendar'] {
  return async (bounds) => {
    if (!calendar) return { sync: 'idle', entries: [] };
    const { entries } = calendar.read(bounds);
    return { sync: 'idle', entries: entries.flatMap((entry): Parameters<Awaited<ReturnType<DashboardPorts['calendar']>>['entries']['push']> =>
      entry.source === 'event' ? [entry] : entry.source === 'task' ? [entry] : []) };
  };
}

/** A skill change is named by its skill; a memory shows the text it would save. */
function learnedRow({ id, kind, targetKey, afterText, beforeText }: LearningEvent): DashboardItem {
  const skill = kind !== 'memory';
  const title = skill ? targetKey.replace(/^[a-z-]+:/u, '') : afterText ?? beforeText ?? '';
  return { id, title: safeText(title, 240), kind: skill ? 'learned-skill' : 'learned-memory', href: learningItemHref(id) };
}

export function bindApprovals({ actionItems, pendingChat, pendingLearning }: Pick<DashboardSources, 'actionItems' | 'pendingChat' | 'pendingLearning'>) {
  return (limit: number, actor: 'user' | 'agent') => {
    const items: DashboardItem[] = pendingChat().map((pending) => ({ id: pending.cardId, title: safeText(pending.title, 240),
      kind: 'chat-approval', href: chatApprovalHref(pending) }));
    const chat = items.length;
    const learning = pendingLearning?.() ?? { events: [], pendingCount: 0 };
    // Ahead of Action Items, which run long enough to push every learned item past the limit.
    items.push(...learning.events.map(learnedRow));
    const proposals = actionItems.enabled() ? actionItems.review.listPage({}) : { items: [], total: 0 };
    items.push(...proposals.items.map(({ id, title }): DashboardItem =>
      ({ id, title: safeText(title, 240), kind: 'action-item', href: actionItemHref(id) })));
    const shown = items.slice(0, limit);
    return { count: chat + proposals.total + learning.pendingCount, chat, actionItems: proposals.total, learned: learning.pendingCount,
      items: actor === 'agent' ? shown.map(assistantDashboardItem) : shown };
  };
}


type DashboardSources = {
  db: DatabaseSync; chatDb: DatabaseSync; tasks: TaskService; actionItems: DesktopNotesWiring['actionItems'];
  pendingChat: () => (ApprovalNotice & { title: string })[];
  /** Learned items that wait for the person's OK; absent when the app runs without learning. */
  pendingLearning?: () => Pick<LearningFeedPage, 'events' | 'pendingCount'>;
  notifications: ReturnType<typeof createDesktopNotifications>; calendar?: CalendarBinding; report?: AdminFailure;
};

export function bindAdminDashboard(sources: DashboardSources): DashboardPorts {
  const assistantView = assistantNotifications(sources.tasks);
  return { records: bindRecords(sources), tasks: () => sources.tasks.list({}), assistantTitle: sources.tasks.assistantTitle,
    openTodos: (tasks, timeZone) => {
      // The dashboard groups by day. Resolve timed deadlines in the viewer's zone before sorting.
      const todos = tasks.filter(({ typeId }) => typeId === todoTypeId).map((task) => {
        const day = taskDeadline(task, timeZone);
        if (!day || day === task.fields['due-date']) return task;
        return { ...task, fields: { ...task.fields, 'due-date': day } };
      });
      return filterTasks(todos, { status: 'open', sort: 'due-asc' });
    },
    approvals: bindApprovals(sources), calendar: bindCalendar(sources.calendar),
    notifications: (limit, actor) => sources.notifications.dashboard(limit, actor === 'agent' ? assistantView : undefined), calendarHref: calendarHash };
}
