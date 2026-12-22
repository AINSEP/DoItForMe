import type { DatabaseSync } from 'node:sqlite';
import type { Run } from '@difm/scheduler';
import { redactSecrets } from '../../../contracts/redaction.ts';
import type { WatchPost } from '../../../contracts/watches.ts';
import type { DesktopNotification } from '../../../contracts/notifications.ts';
import type { DesktopSchedule, ScheduleDelivery, ScheduleHistory } from '../../../contracts/schedules.ts';
import type { SentDelivery } from '@difm/tasks/adapters';
import type { createDesktopNotifications } from './messaging-resources.ts';

type Delivery = NonNullable<ScheduleHistory['delivery']>;
type Notifications = ReturnType<typeof createDesktopNotifications>;
const eventId = ({ id }: { id: string }) => 'schedule-delivery:' + id;

function deliveryEvent({ run, schedule, delivery, cursor, text, label, posts }: {
  run: Run; schedule: DesktopSchedule; delivery: ScheduleDelivery; cursor: number; text: string; label: string; posts?: WatchPost[];
}): DesktopNotification {
  return {
    id: eventId(run), name: 'schedule-finished', at: run.finishedAt!, severity: schedule.severity ?? 'low',
    title: redactSecrets({ input: schedule.name }), body: redactSecrets({ input: text }).slice(0, 16_000),
    ...(posts?.length && { watchPosts: posts, bannerBody: posts.map(({ title }) => title).join('\n').slice(0, 240) }),
    target: { kind: 'schedule-run', cursor }, scheduleDelivery: { label },
    ...(delivery.kind === 'channel' ? { messagingPairingIds: { [delivery.id]: delivery.pairingId } } : {}),
  };
}

function suppressScheduleSummary(delivery: ScheduleDelivery, severity: NonNullable<DesktopSchedule['severity']>, text?: string) {
  return (delivery.kind === 'desktop' && Boolean(text)) || !['critical', 'high'].includes(severity);
}

function recoverScheduleDeliveries(db: DatabaseSync) {
  // The profile lease guarantees the previous process cannot still be sending.
  db.exec(`
    UPDATE notifications_fenced_outbox SET status = CASE status WHEN 'dispatching' THEN 'uncertain' ELSE 'pending' END,
      claim_token = '', lease_expires_at = '1970-01-01T00:00:00.000Z',
      unresolved_attempt = CASE WHEN status = 'dispatching' THEN coalesce(unresolved_attempt, attempts) ELSE unresolved_attempt END
    WHERE status IN ('leased','dispatching') AND idempotency_key LIKE 'schedule-delivery:%';
  `);
}

function bindSentMessage(db: DatabaseSync) {
  const sent = db.prepare(`
    SELECT json_extract(event, '$.title') AS title, json_extract(event, '$.body') AS body,
      json_extract(event, '$.scheduleDelivery.label') AS label FROM notifications_events WHERE id = ?
  `);
  return ({ id }: { id: string }) => sent.get(eventId({ id })) as SentDelivery | undefined;
}

export function bindScheduleDelivery({ db, notifications }: { db: DatabaseSync; notifications: Notifications }) {
  recoverScheduleDeliveries(db);
  const cursor = db.prepare('SELECT sequence AS cursor FROM scheduler_runs WHERE id = ?');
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
  return {
    preview: bindSentMessage(db),
    record: ({ run, schedule, text, label, posts }: { run: Run; schedule: DesktopSchedule; text?: string; label: string; posts?: WatchPost[] }) => {
      const { delivery } = schedule;
      const severity = schedule.severity ?? 'low';
      const target = cursor.get(run.id) as { cursor: number };
      setSeverity.run(severity, target.cursor);
      const isFeedWatch = schedule.job.handler === 'watch-feed';
      if (isFeedWatch) suppressSummary.run(target.cursor);
      if (!delivery || run.status !== 'succeeded') return;
      if (!isFeedWatch && suppressScheduleSummary(delivery, severity, text)) suppressSummary.run(target.cursor);
      if (!text) return;
      const event = deliveryEvent({ run, schedule, delivery, cursor: target.cursor, text, label, posts });
      const channel = delivery.kind === 'desktop' ? 'desktop' : delivery.id;
      notifications.service.enqueue({ event, channels: [channel] });
      if (!notifications.hasChannel(channel)) deny.run(event.id);
      notifications.wake();
    },
    status: (run: Run) => status.get(eventId(run)) as Delivery | undefined,
    revision: ({ id }: { id: string }) => {
      const event = eventId({ id });
      return JSON.stringify([route.get(event), status.get(event)]);
    },
    retry: ({ id }: { id: string }) => {
      const event = eventId({ id });
      const channel = route.get(event)?.['channel'];
      if (typeof channel !== 'string' || !notifications.hasChannel(channel)) throw new Error('The original delivery channel is unavailable.');
      if (!retry.run(new Date().toISOString(), event).changes) throw new Error('This delivery cannot be retried.');
      notifications.changed();
      notifications.wake();
    },
  };
}
