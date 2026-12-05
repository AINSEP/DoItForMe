import type { DatabaseSync } from 'node:sqlite';
import { redactSecrets } from '../contracts/redaction.ts';
import { notificationSeverity, triggerLabels, type DesktopNotification } from '../contracts/notifications.ts';
import { sqliteTransaction } from './sqlite-client.ts';

const batch = 100;
const approvalLeadMs = 60 * 60_000;
type Enqueue = (input: { event: DesktopNotification }) => boolean;
type Ports = { db: DatabaseSync };

const scheduleOutcomes: Readonly<Partial<Record<string, string>>> = {
  succeeded: 'Schedule run completed', failed: 'Schedule run failed',
  interrupted: 'Schedule run interrupted', limited: 'Schedule run reached its limit',
};
type Source = {
  sequence: number; name: DesktopNotification['name']; taskId: string | null; runCursor: number | null;
  label: string | null; runStatus: string | null; at: number;
  scheduleSeverity: string | null; scheduleHandler: string | null;
};
type Approval = { id: string; taskId: string; expiresAt: number; title: string };

function inboxLabel({ title, fallback }: { title: string | null; fallback: string }) {
  return title ? redactSecrets({ input: title }).slice(0, 160) : fallback;
}

function fromSource({ sequence, name, taskId, runCursor, label, runStatus, at, scheduleSeverity }: Source): DesktopNotification {
  const id = `result:${sequence}`;
  if (taskId !== null) return { id, name, at, title: triggerLabels[name],
    severity: name === 'task-failed' ? 'high' : name === 'task-done' ? 'low' : 'normal',
    body: inboxLabel({ title: label, fallback: 'Task' }), target: { kind: 'task', id: taskId } };
  if (runCursor === null) throw new Error('Notification target is missing.');
  const configured = notificationSeverity.safeParse(scheduleSeverity).data;
  const severity = configured === 'critical' ? 'critical'
    : runStatus === 'succeeded' ? configured ?? 'low' : 'high';
  return { id, name, at, title: scheduleOutcomes[runStatus ?? ''] ?? triggerLabels[name],
    severity,
    body: inboxLabel({ title: label, fallback: 'Schedule' }), target: { kind: 'schedule-run', cursor: runCursor } };
}

function bindOutcomes({ db }: Ports) {
  const pending = db.prepare(`SELECT n.sequence, n.name, n.task_id AS taskId, n.run_sequence AS runCursor,
    coalesce(t.title, r.schedule_name) AS label, r.status AS runStatus, n.at,
    json_extract(s.input, '$.job.handler') AS scheduleHandler,
    coalesce(n.severity, json_extract(s.input, '$.severity')) AS scheduleSeverity FROM notifications_desktop_events n
    LEFT JOIN tasks t ON t.id = n.task_id LEFT JOIN scheduler_runs r ON r.sequence = n.run_sequence
    LEFT JOIN scheduler_schedules s ON s.id = r.schedule_id
    ORDER BY n.sequence LIMIT ?`);
  const remove = db.prepare('DELETE FROM notifications_desktop_events WHERE sequence = ?');
  return ({ enqueue }: { enqueue: Enqueue }) => {
    const rows = pending.all(batch) as Source[];
    let inserted = 0;
    if (!rows.length) return inserted;
    sqliteTransaction({ db, work: () => {
      for (const row of rows) {
        // A recovered or failed watch has no posts to deliver. Never substitute a run summary.
        if (row.scheduleHandler !== 'watch-feed') inserted += Number(enqueue({ event: fromSource(row) }));
        remove.run(row.sequence);
      }
    } });
    return inserted;
  };
}

function bindApprovals({ db }: Ports) {
  const due = db.prepare(`SELECT a.id, a.task_id AS taskId, a.expires_at AS expiresAt, t.title
    FROM task_approvals a JOIN tasks t ON t.id = a.task_id
    WHERE a.state IN ('pending', 'approved') AND a.expires_at > ? AND a.expires_at <= ?
      AND NOT EXISTS (SELECT 1 FROM notifications_events WHERE id = 'approval:' || a.id)
    ORDER BY a.expires_at LIMIT ?`);
  return ({ enqueue, now }: { enqueue: Enqueue; now: number }) => {
    const rows = due.all(now, now + approvalLeadMs, batch) as Approval[];
    let inserted = 0;
    for (const { id, taskId, expiresAt, title } of rows) {
      inserted += Number(enqueue({ event: { id: `approval:${id}`, at: now, name: 'approval-expiring',
        severity: 'high', title: triggerLabels['approval-expiring'], body: inboxLabel({ title, fallback: 'Task' }),
        target: { kind: 'task', id: taskId }, approval: { id, expiresAt } } }));
    }
    return inserted;
  };
}

function bindEligibility({ db }: Ports) {
  const approval = db.prepare(`SELECT 1 FROM task_approvals WHERE id = ? AND state IN ('pending', 'approved') AND expires_at > ?`);
  const waiting = db.prepare(`SELECT 1 FROM tasks t WHERE t.id = ? AND t.status NOT IN ('done','skipped','submitted','follow-up')
    AND (t.status IN ('waiting-on-you','ready-to-submit') OR
      EXISTS (SELECT 1 FROM task_steps WHERE task_id = t.id AND state = 'waiting-on-you'))`);
  return ({ event, at }: { event: DesktopNotification; at: number }) => {
    if (event.approval) return Boolean(approval.get(event.approval.id, at));
    if (event.name === 'task-waiting' && event.target.kind === 'task') return Boolean(waiting.get(event.target.id));
    return true;
  };
}

export function bindNotificationSources(ports: Ports) {
  return { outcomes: bindOutcomes(ports), reminders: bindApprovals(ports), eligible: bindEligibility(ports) };
}
