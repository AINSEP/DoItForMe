import type { DatabaseSync } from 'node:sqlite';
import type { Run } from '@difm/scheduler';
import { redactSecrets } from '../../../contracts/redaction.ts';
import type { WatchPost } from '../../../contracts/watches.ts';
import type { DesktopNotification } from '../../../contracts/notifications.ts';
import type { DesktopSchedule, ScheduleDelivery, ScheduleHistory } from '../../../contracts/schedules.ts';
import type { createDesktopNotifications } from '../../notifications-wiring.ts';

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

export function bindScheduleDelivery({ db, notifications }: { db: DatabaseSync; notifications: Notifications }) {
  // The profile lease guarantees the previous process cannot still be sending.
  db.exec(`
    UPDATE notifications_outbox SET status = CASE status WHEN 'dispatching' THEN 'uncertain' ELSE 'pending' END,
      claim_token = NULL, lease_expires_at = NULL
    WHERE status IN ('leased','dispatching') AND event_id LIKE 'schedule-delivery:%';
  `);
  const cursor = db.prepare('SELECT sequence AS cursor FROM scheduler_runs WHERE id = ?');
  const suppressSummary = db.prepare('DELETE FROM notifications_desktop_events WHERE run_sequence = ?');
  const setSeverity = db.prepare('UPDATE notifications_desktop_events SET severity = ? WHERE run_sequence = ?');
  const status = db.prepare(`
    SELECT CASE WHEN json_extract(e.event, '$.inboxOnly') = 1 THEN 'Available in the notification inbox'
      ELSE json_extract(e.event, '$.scheduleDelivery.label') END AS label, d.status, d.attempts
    FROM notifications_outbox d JOIN notifications_events e ON e.id = d.event_id WHERE e.id = ?
  `);
  const deny = db.prepare("UPDATE notifications_outbox SET status = 'denied' WHERE event_id = ? AND status = 'pending'");
  const route = db.prepare('SELECT channel FROM notifications_outbox WHERE event_id = ?');
  const retry = db.prepare(`
    UPDATE notifications_outbox SET status = 'pending', next_at = ?, attempts_at_retry = attempts
    WHERE event_id = ? AND status IN ('failed','denied')
  `);
  return {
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
    retry: ({ id }: { id: string }) => {
      const event = eventId({ id });
      const channel = route.get(event)?.['channel'];
      if (typeof channel !== 'string' || !notifications.hasChannel(channel)) throw new Error('The original delivery channel is unavailable.');
      if (!retry.run(Date.now(), event).changes) throw new Error('This delivery cannot be retried.');
      notifications.changed();
      notifications.wake();
    },
  };
}
