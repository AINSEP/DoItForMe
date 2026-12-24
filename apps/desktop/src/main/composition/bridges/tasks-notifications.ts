import type { DatabaseSync } from 'node:sqlite';
import { scheduleDeliveryPrefix } from '@difm/contracts';
import type { Run } from '@difm/scheduler';
import { redactSecrets } from '../../../contracts/redaction.ts';
import type { WatchPost } from '../../../contracts/watches.ts';
import type { DesktopNotification } from '../../../contracts/notifications.ts';
import type { DesktopSchedule, ScheduleDelivery } from '../../../contracts/schedules.ts';
import { bindScheduleRunCursor } from '@difm/tasks/adapters';
import { bindScheduleDeliveryStore, recoverScheduleDeliveries } from '@difm/messaging-notify/adapters';
import type { createDesktopNotifications } from './messaging-resources.ts';

type Notifications = ReturnType<typeof createDesktopNotifications>;
const eventId = ({ id }: { id: string }) => scheduleDeliveryPrefix + id;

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
  recoverScheduleDeliveries(db);
  const cursor = bindScheduleRunCursor(db);
  const store = bindScheduleDeliveryStore(db);
  return {
    preview: ({ id }: { id: string }) => store.preview(eventId({ id })),
    record: ({ run, schedule, text, label, posts }: { run: Run; schedule: DesktopSchedule; text?: string; label: string; posts?: WatchPost[] }) => {
      const { delivery } = schedule;
      const severity = schedule.severity ?? 'low';
      const sequence = cursor(run.id);
      store.setSeverity(severity, sequence);
      const isFeedWatch = schedule.job.handler === 'watch-feed';
      if (isFeedWatch) store.suppressSummary(sequence);
      if (!delivery || run.status !== 'succeeded') return;
      if (!isFeedWatch && suppressScheduleSummary(delivery, severity, text)) store.suppressSummary(sequence);
      if (!text) return;
      const event = deliveryEvent({ run, schedule, delivery, cursor: sequence, text, label, posts });
      const channel = delivery.kind === 'desktop' ? 'desktop' : delivery.id;
      notifications.service.enqueue({ event, channels: [channel] });
      if (!notifications.hasChannel(channel)) store.deny(event.id);
      notifications.wake();
    },
    status: (run: Run) => store.status(eventId(run)),
    revision: ({ id }: { id: string }) => {
      const event = eventId({ id });
      return JSON.stringify([store.route(event), store.status(event)]);
    },
    retry: ({ id }: { id: string }) => {
      const event = eventId({ id });
      const channel = store.route(event)?.['channel'];
      if (typeof channel !== 'string' || !notifications.hasChannel(channel)) throw new Error('The original delivery channel is unavailable.');
      if (!store.retry(new Date().toISOString(), event)) throw new Error('This delivery cannot be retried.');
      notifications.changed();
      notifications.wake();
    },
  };
}
