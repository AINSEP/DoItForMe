import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { sourcePath, type ActionCandidate } from '@difm/contracts';
import { actionItemHref, actionItemRoute } from '@difm/contracts';
import type { ActionReview } from './review-store.ts';

const datePairMessage = 'Provide both since and until, or omit both for the last seven UTC dates.';
const dateWindowMessage = 'Choose a date window from 1 to 31 days.';

function outsideDateWindow(since: string, until: string) {
  const length = (Date.parse(until) - Date.parse(since)) / 86_400_000;
  return length < 0 || length > 30;
}

export const weeklyInput = z.strictObject({ since: z.iso.date().optional(), until: z.iso.date().optional() })
  .superRefine(({ since, until }, ctx) => {
    if ((since === undefined) !== (until === undefined)) {
      ctx.addIssue({ code: 'custom', path: [since === undefined ? 'since' : 'until'], message: datePairMessage });
    }
    // Refused here so the caller is told why; an error thrown while running reaches it without the reason.
    if (since !== undefined && until !== undefined && outsideDateWindow(since, until)) {
      ctx.addIssue({ code: 'custom', path: ['until'], message: dateWindowMessage });
    }
  });
type ReportInput = z.infer<typeof weeklyInput>;
type ReviewRow = { id: string; title: string; typeId: string; status: string };

function dateRange({ since, until, now }: ReportInput & { now: () => number }) {
  if (since !== undefined && until !== undefined) return { since, until };
  if (since !== undefined || until !== undefined) throw new Error(datePairMessage);
  const end = new Date(now());
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);
  return { since: start.toISOString().slice(0, 10), until: end.toISOString().slice(0, 10) };
}

function weeklyActionItem({ id, title, owner, dueDate, source, sourceTitle }: ActionCandidate) {
  return { id, title, status: 'pending-review', owner, dueDate, path: actionItemHref(id),
    source: { ...source, title: sourceTitle, path: sourcePath(source) } };
}

export function bindWeeklyTasks({ db, now, review, forAssistant }: { db: DatabaseSync; now: () => number; review: Pick<ActionReview, 'pendingPage'>;
  forAssistant: <T extends { id: string; title: string }>(task: T) => T;
}) {
  const done = db.prepare(`SELECT t.id, t.title, t.type_id AS typeId, t.status, max(e.at) AS completedAt
    FROM tasks t JOIN task_events e ON e.task_id=t.id
    WHERE t.status='done' AND (e.message LIKE 'Status changed from % to done.' OR e.message='Task created (done).')
    GROUP BY t.id HAVING completedAt >= ? AND completedAt < ? ORDER BY completedAt DESC LIMIT 101`);
  const waiting = db.prepare(`SELECT id, title, type_id AS typeId, status, updated_at AS at FROM tasks
    WHERE status IN ('waiting-on-you','ready-to-submit') ORDER BY updated_at DESC LIMIT 101`);
  return (input: ReportInput) => {
    const { since, until } = dateRange({ ...input, now });
    const start = new Date(since);
    const end = new Date(until);
    if (outsideDateWindow(since, until)) throw new Error(dateWindowMessage);
    end.setUTCDate(end.getUTCDate() + 1);
    const completed = done.all(start.toISOString(), end.toISOString()) as ReviewRow[];
    const pending = waiting.all() as ReviewRow[];
    const queue = review.pendingPage();
    // Only the assistant reads this report.
    return { since, until, done: completed.slice(0, 100).map(forAssistant), waiting: pending.slice(0, 100).map(forAssistant),
      actionItems: queue.items.map(weeklyActionItem), actionItemsPath: actionItemRoute,
      truncated: completed.length > 100 || pending.length > 100 || queue.truncated };
  };
}
