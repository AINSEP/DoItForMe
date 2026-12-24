import type { DatabaseSync } from 'node:sqlite';
import { scheduleDeliveryPrefix, type DesktopSchedule, type ScheduleHistory } from '@difm/contracts';

type Delivery = NonNullable<ScheduleHistory['delivery']>;
type SentDelivery = { title: string | null; body: string | null; label: string | null };

export function recoverScheduleDeliveries(db: DatabaseSync) {
  // The profile lease guarantees the previous process cannot still be sending.
  db.prepare(`
    UPDATE notifications_fenced_outbox SET status = CASE status WHEN 'dispatching' THEN 'uncertain' ELSE 'pending' END,
      claim_token = '', lease_expires_at = '1970-01-01T00:00:00.000Z',
      unresolved_attempt = CASE WHEN status = 'dispatching' THEN coalesce(unresolved_attempt, attempts) ELSE unresolved_attempt END
    WHERE status IN ('leased','dispatching') AND idempotency_key LIKE ?
  `).run(scheduleDeliveryPrefix + '%');
}

function bindSentMessage(db: DatabaseSync) {
  const sent = db.prepare(`
    SELECT json_extract(event, '$.title') AS title, json_extract(event, '$.body') AS body,
      json_extract(event, '$.scheduleDelivery.label') AS label FROM notifications_events WHERE id = ?
  `);
  return (event: string) => sent.get(event) as SentDelivery | undefined;
}

export function bindScheduleDeliveryStore(db: DatabaseSync) {
  const suppressSummary = db.prepare('DELETE FROM notifications_desktop_events WHERE run_sequence = ?');
  const setSeverity = db.prepare('UPDATE notifications_desktop_events SET severity = ? WHERE run_sequence = ?');
  const status = db.prepare(`
    SELECT CASE WHEN json_extract(e.event, '$.inboxOnly') = 1 THEN 'Available in the notification inbox'
      ELSE json_extract(e.event, '$.scheduleDelivery.label') END AS label, d.status, d.attempts + d.attempts_before_retry AS attempts
    FROM notifications_fenced_outbox d JOIN notifications_events e ON e.id = d.idempotency_key WHERE e.id = ?
  `);
  const deny = db.prepare("UPDATE notifications_fenced_outbox SET status = 'denied' WHERE idempotency_key = ? AND status = 'pending'");
  const route = db.prepare('SELECT scope AS channel FROM notifications_fenced_outbox WHERE idempotency_key = ?');
  const retry = db.prepare(`
    UPDATE notifications_fenced_outbox SET status = 'pending', next_attempt_at = ?,
      attempts_before_retry = attempts_before_retry + attempts, attempts = 0
    WHERE idempotency_key = ? AND status IN ('failed','denied')
  `);
  const preview = bindSentMessage(db);
  return {
    preview,
    suppressSummary: (cursor: number) => suppressSummary.run(cursor),
    setSeverity: (severity: NonNullable<DesktopSchedule['severity']>, cursor: number) => setSeverity.run(severity, cursor),
    status: (event: string) => status.get(event) as Delivery | undefined,
    route: (event: string) => route.get(event) as { channel: string } | undefined,
    deny: (event: string) => deny.run(event),
    retry: (at: string, event: string) => retry.run(at, event).changes,
  };
}
