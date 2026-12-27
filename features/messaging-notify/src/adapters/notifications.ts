import { notificationHash, redactSecrets, type ChatFailureReporter, type DashboardItem } from '@difm/contracts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { withSyncSqliteTransaction } from '@jini-ai/db/kernel/sqlite';
import { createDesktopNotifications as createNotificationService, createSqliteNotificationStore, type NotificationChannel } from '@jini-ai/infra/notifications';
import { createNodeOutboxScheduler, type FencedOutboxPort } from '@jini-ai/infra/events/outbox';
import { createSystemClock } from '@jini-ai/platform/system';
import { z } from 'zod';
import { testNotificationInput, type DesktopNotification, type DesktopNotificationPreferences,
  type NotificationPermission, type NotificationOpen } from '@difm/contracts';
import { externalLink } from '@difm/contracts';
import { bindNotificationSources } from './notification-sources.ts';
import { drainNotificationChannels, routeNotification, type SupplementalNotificationChannel } from './notification-channel-registration.ts';
import { migrateDesktopNotificationSources } from './notifications-migration.ts';

const channel = 'desktop';
// Turn banners on for fresh profiles without overriding saved opt-outs or OS permission.
const defaults: DesktopNotificationPreferences = {
  triggers: { 'task-waiting': true, 'task-done': true, 'task-failed': true, 'schedule-finished': true, 'approval-expiring': true },
  quietHours: null,
};

function localMinute({ at }: { at: number }) {
  const local = new Date(at);
  return local.getHours() * 60 + local.getMinutes();
}

type Service = ReturnType<typeof createNotificationService<DesktopNotification>>;
type Sources = ReturnType<typeof bindNotificationSources>;

function bindNotificationPump({ service, sources, now, changed, extra, report }: {
  service: Service; sources: Sources; now: () => number; changed: () => void; extra: readonly SupplementalNotificationChannel[]; report?: ChatFailureReporter;
}) {
  let closed = false;
  let paused = false;
  let pending: Promise<void> | undefined;
  const enqueue = routeNotification({ enqueue: service.enqueue, primary: channel, extra });
  const collect = () => {
    const outcomes = sources.outcomes({ enqueue });
    const reminders = service.preferences().triggers['approval-expiring'] ? sources.reminders({ enqueue, now: now() }) : 0;
    if (outcomes + reminders > 0) changed();
    for (const adapter of extra) adapter.collect({ enqueue: service.enqueue });
  };
  const drain = () => closed ? 0 : drainNotificationChannels({ drain: service.drain, primary: channel, extra, report });
  const wake = () => {
    if (closed || paused || pending) return;
    pending = Promise.resolve().then(collect).then(drain).then((changedCount) => {
      if (changedCount) changed();
    }).catch((error: unknown) => { report?.({ operation: 'notification.process', error }); }).finally(() => { pending = undefined; });
  };
  const timer = setInterval(wake, 4_000);
  timer.unref();
  wake();
  return {
    wake,
    pause: async () => { paused = true; await pending; },
    resume: () => { paused = false; wake(); },
    isClosed: () => closed,
    close: () => { closed = true; clearInterval(timer); return pending ?? Promise.resolve(); },
  };
}

function watchPostLink(event: DesktopNotification, postIndex?: number) {
  const posts = event.watchPosts ?? [];
  const url = postIndex === undefined ? posts.find((post) => post.url)?.url : posts[postIndex]?.url;
  const link = url ? externalLink(url) : undefined;
  if (postIndex !== undefined && !link) throw new Error('This notification has no link for that post.');
  return link;
}

function bindNativeOpen({ service, changed, focus, isClosed, now, openPost, report }: {
  service: Service; changed: () => void; focus: () => void; isClosed: () => boolean; now: () => number; openPost?: (url: string) => Promise<void>; report?: ChatFailureReporter;
}) {
  let current: NotificationOpen | null = null;
  let last: { deliveryId: string; at: number } | undefined;
  const request = (action: { target: DesktopNotification['target']; postUrl?: string } | { dismiss: true }) => {
    current = { token: randomUUID(), ...action };
    changed();
  };
  const show = (event: DesktopNotification, postIndex?: number) => {
    const post = watchPostLink(event, postIndex);
    if (post && openPost) {
      changed();
      void openPost(post.href).catch((error: unknown) => {
        report?.({ operation: 'notification.openPost', error });
        focus();
        request({ target: event.target });
      });
      return;
    }
    focus();
    request({ target: event.target, ...(post ? { postUrl: post.href } : {}) });
  };
  return {
    current: () => current,
    setOpen: (open: boolean) => request(open ? { target: { kind: 'inbox' } } : { dismiss: true }),
    openTarget: show,
    acknowledge: ({ token }: { token: string }) => { if (current?.token === token) current = null; },
    open: ({ deliveryId }: { deliveryId: string }) => {
      const at = now();
      if (isClosed() || (last?.deliveryId === deliveryId && at - last.at < 500)) return;
      const event = service.eventForDelivery({ channel, deliveryId });
      if (!event) return;
      last = { deliveryId, at };
      if (event.target.kind !== 'inbox') service.markRead({ id: event.id, channel });
      show(event);
    },
  };
}

export type DesktopDispatch = Awaited<ReturnType<NotificationChannel<DesktopNotification>['send']>> | { kind: 'inbox-only' };
export type BindNotificationSink = (input: { open: (input: { deliveryId: string }) => void }) => {
  channel: { send: (input: Parameters<NotificationChannel<DesktopNotification>['send']>[0]) => Promise<DesktopDispatch> };
  activate: () => void;
};
export type NotificationSink = {
  bind: BindNotificationSink;
  host: NotificationPermission['host'];
  supported: () => boolean;
  openSettings?: () => Promise<void>;
  openPost?: (url: string) => Promise<void>;
};

type DesktopPorts = {
  db: DatabaseSync; changed: () => void; focus: () => void; extra?: readonly SupplementalNotificationChannel[];
  outbox: FencedOutboxPort<DesktopNotification>;
  sink: NotificationSink; transaction: (work: () => void) => void; report?: ChatFailureReporter;
};

function bindDashboard(service: Service) {
  const safe = (input: string, max: number) => redactSecrets({ input }).slice(0, max);
  return (limit: number, view: (event: DesktopNotification) => DesktopNotification = (event) => event) => {
    const { critical, high, events } = service.urgent({ channel, limit });
    const items = events.map(view).map(({ id, title, body, at, severity, target }): DashboardItem => ({
      id, title: safe(title, 240), detail: safe(body, 400), at, severity, kind: 'notification',
      href: target.kind === 'inbox' ? '#/dashboard?notification=' + encodeURIComponent(id) : notificationHash({ target }),
    }));
    return { count: critical + high, critical, high, items };
  };
}

function bindChannels({ db, adapter, extra, report }: {
  db: DatabaseSync; adapter: ReturnType<BindNotificationSink>; extra: readonly SupplementalNotificationChannel[]; report?: ChatFailureReporter;
}) {
  const saveInboxOnly = db.prepare("UPDATE notifications_events SET event = json_set(event, '$.inboxOnly', json('true')) WHERE id = ?");
  const desktop: SupplementalNotificationChannel['adapter'] = {
    send: async (input) => {
      const result = await adapter.channel.send(input);
      if (result.kind !== 'inbox-only') return result;
      saveInboxOnly.run(input.event.id);
      return { kind: 'delivered' };
    },
  };
  const channels = new Map([[channel, desktop]]);
  for (const adapter of extra) channels.set(adapter.id, adapter.adapter);
  return new Map([...channels].map(([id, sink]) => [id, {
    send: async (input: Parameters<NotificationChannel<DesktopNotification>['send']>[0]) => {
      try { return await sink.send(input); }
      catch (error) {
        report?.({ operation: 'notification.deliver', error });
        return { kind: 'uncertain' as const };
      }
    },
  }]));
}

function bindTest({ service, now, changed, wake }: { service: Service; now: () => number; changed: () => void; wake: () => void }) {
  return ({ title, body }: z.output<typeof testNotificationInput>) => {
    const id = 'test:' + randomUUID();
    service.enqueue({ channels: [channel], event: {
      id, name: 'schedule-finished', severity: 'low', at: now(), target: { kind: 'inbox' },
      title: title ? redactSecrets({ input: title }) : 'Test notification',
      body: body ? redactSecrets({ input: body }) : 'This is what a notification looks like.',
    } });
    changed();
    wake();
    return { id };
  };
}

export function createDesktopNotifications({ db, changed, focus, extra = [], sink, transaction, report, outbox }: DesktopPorts) {
  migrateDesktopNotificationSources({ db });
  const sources = bindNotificationSources({ db, transaction });
  const store = createSqliteNotificationStore<DesktopNotification>({ db, outbox, createId: () => randomUUID().replaceAll('-', ''),
    transaction: withSyncSqliteTransaction });
  const clock = createSystemClock();
  const open = (input: { deliveryId: string }) => navigation.open(input);
  const adapter = sink.bind({ open });
  const channels = bindChannels({ db, adapter, extra, report });
  const supplemental = new Map(extra.map((adapter) => [adapter.id, adapter]));
  const service = createNotificationService<DesktopNotification>({
    store, defaults, channels, localMinute, explicit: (event) => Boolean(event.scheduleDelivery) || event.target.kind === 'inbox',
    eligible: (input) => sources.eligible(input) && (supplemental.get(input.channel)?.eligible(input) ?? true),
    clock, scheduler: createNodeOutboxScheduler({}), random: Math.random,
    logger: { error: (message, fields) => { report?.({ operation: 'notification.outbox', error: fields?.['error'] ?? message.message }); } },
  });
  const pump = bindNotificationPump({ service, sources, now: clock.nowMs, changed, extra, report });
  const navigation = bindNativeOpen({ service, changed, focus, isClosed: pump.isClosed, now: clock.nowMs, openPost: sink.openPost, report });
  const permission = (): NotificationPermission => ({
    host: sink.host, supported: sink.supported(),
    permission: 'unknown', settingsAvailable: Boolean(sink.openSettings),
  });
  const openSettings = async () => {
    await sink.openSettings?.();
    return { opened: Boolean(sink.openSettings) };
  };
  const test = bindTest({ service, now: clock.nowMs, changed, wake: pump.wake });
  adapter.activate();
  return { service, navigation, dashboard: bindDashboard(service), ...pump, changed, test, permission, openSettings, hasChannel: (id: string) => channels.has(id) };
}
