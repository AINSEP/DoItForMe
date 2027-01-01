import { completionCondition } from '../tasks/activity.ts';
import type { DatabaseSync } from 'node:sqlite';
import { dateRange, dateWindowMessage, outsideDateWindow, type ReportInput } from '../../core/weekly-tasks.ts';
import { sourcePath, type ActionCandidate } from '@difm/contracts';
import { actionItemHref, actionItemRoute } from '@difm/contracts';
import type { ActionReview } from './review-store.ts';

type ReviewRow = { id: string; title: string; typeId: string; status: string };

function weeklyActionItem({ id, title, owner, dueDate, source, sourceTitle }: ActionCandidate) {
  return { id, title, status: 'pending-review', owner, dueDate, path: actionItemHref(id),
    source: { ...source, title: sourceTitle, path: sourcePath(source) } };
}

export function bindWeeklyTasks({ db, now, review, forAssistant }: { db: DatabaseSync; now: () => number; review: Pick<ActionReview, 'pendingPage'>;
  forAssistant: <T extends { id: string; title: string }>(task: T) => T;
}) {
  const done = db.prepare(`SELECT t.id, t.title, t.type_id AS typeId, t.status, max(e.at) AS completedAt
    FROM tasks t JOIN task_events e ON e.task_id=t.id
    WHERE t.status='done' AND ${completionCondition(db)}
    GROUP BY t.id HAVING completedAt >= ? AND completedAt < ? ORDER BY completedAt DESC LIMIT 101`);
  const waiting = db.prepare(`SELECT id, title, type_id AS typeId, status, updated_at AS at FROM tasks
    WHERE status IN ('waiting-on-you','ready-to-submit') ORDER BY updated_at DESC LIMIT 101`);
  return (input: ReportInput, includeActionItems = true) => {
    const { since, until } = dateRange({ ...input, now });
    const start = new Date(since);
    const end = new Date(until);
    if (outsideDateWindow(since, until)) throw new Error(dateWindowMessage);
    end.setUTCDate(end.getUTCDate() + 1);
    const completed = done.all(start.toISOString(), end.toISOString()) as ReviewRow[];
    const pending = waiting.all() as ReviewRow[];
    const queue = includeActionItems ? review.pendingPage() : { items: [], truncated: false };
    // Only the assistant reads this report.
    return { since, until, done: completed.slice(0, 100).map(forAssistant), waiting: pending.slice(0, 100).map(forAssistant),
      actionItems: queue.items.map(weeklyActionItem), actionItemsPath: actionItemRoute,
      ...(!includeActionItems && { actionItemsAvailable: false }),
      truncated: completed.length > 100 || pending.length > 100 || queue.truncated };
  };
}
