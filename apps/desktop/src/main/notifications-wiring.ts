import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createNotifications } from '@difm/notifications';
import { createSqliteNotificationStore, migrateNotifications } from '@difm/notifications/sqlite';
import { createNodeOutboxScheduler } from '@jini-ai/infra/events/outbox';
import { createSystemClock } from '@jini-ai/platform/system';
import { notificationChannel, notificationRequest, type DesktopNotification, type DesktopNotificationPreferences,
  type NotificationOpen } from '../contracts/notifications.ts';
import { bindDesktopNotificationChannel, type NativeNotificationPorts } from './desktop-notification-adapter.ts';
import { bindNotificationSources } from './notification-sources.ts';
import { drainNotificationChannels, routeNotification, type SupplementalNotificationChannel } from './notification-channel-registration.ts';
import { migrateDesktopNotificationSources } from './notifications-migration.ts';

const channel = 'desktop';
const defaults: DesktopNotificationPreferences = {
  triggers: { 'task-waiting': true, 'task-done': true, 'task-failed': true, 'schedule-finished': true, 'approval-expiring': true },
  quietHours: null,
};

function localMinute({ at }: { at: number }) {
  const local = new Date(at);
  return local.getHours() * 60 + local.getMinutes();
}

type Service = ReturnType<typeof createNotifications<DesktopNotification>>;
type Sources = ReturnType<typeof bindNotificationSources>;

function bindNotificationPump({ service, sources, now, changed, extra }: {
  service: Service; sources: Sources; now: () => number; changed: () => void; extra: readonly SupplementalNotificationChannel[];
}) {
  let closed = false;
  let pending: Promise<void> | undefined;
  const enqueue = routeNotification({ enqueue: service.enqueue, primary: channel, extra });
  const collect = () => {
    const outcomes = sources.outcomes({ enqueue });
    const reminders = service.preferences().triggers['approval-expiring'] ? sources.reminders({ enqueue, now: now() }) : 0;
    if (outcomes + reminders > 0) changed();
    for (const adapter of extra) adapter.collect({ enqueue: service.enqueue });
  };
  const drain = () => closed ? 0 : drainNotificationChannels({ drain: service.drain, primary: channel, extra });
  const wake = () => {
    if (closed || pending) return;
    pending = Promise.resolve().then(collect).then(drain).then((changedCount) => {
      if (changedCount) changed();
    }).catch((error: unknown) => console.error('[difm] Notification processing failed', error)).finally(() => { pending = undefined; });
  };
  const timer = setInterval(wake, 4_000);
  timer.unref();
  wake();
  return {
    wake,
    isClosed: () => closed,
    close: () => { closed = true; clearInterval(timer); return pending ?? Promise.resolve(); },
  };
}

function bindNativeOpen({ service, changed, focus, isClosed, now }: {
  service: Service; changed: () => void; focus: () => void; isClosed: () => boolean; now: () => number;
}) {
  let current: NotificationOpen | null = null;
  let last: { deliveryId: string; at: number } | undefined;
  return {
    current: () => current,
    acknowledge: ({ token }: { token: string }) => { if (current?.token === token) current = null; },
    open: ({ deliveryId }: { deliveryId: string }) => {
      const at = now();
      if (isClosed() || (last?.deliveryId === deliveryId && at - last.at < 500)) return;
      const event = service.eventForDelivery({ channel, deliveryId });
      if (!event) return;
      last = { deliveryId, at };
      service.markRead({ id: event.id, channel });
      current = { token: randomUUID(), target: event.target };
      focus();
      changed();
    },
  };
}

export type NotificationHost =
  | { native: NativeNotificationPorts }
  | { bindNative: (input: Pick<Parameters<typeof bindDesktopNotificationChannel>[0], 'open'>) => ReturnType<typeof bindDesktopNotificationChannel> };

type DesktopPorts = NotificationHost & {
  db: DatabaseSync; changed: () => void; focus: () => void; extra?: readonly SupplementalNotificationChannel[];
};

export function createDesktopNotifications({ db, changed, focus, extra = [], ...host }: DesktopPorts) {
  migrateNotifications({ db });
  migrateDesktopNotificationSources({ db });
  const sources = bindNotificationSources({ db });
  const store = createSqliteNotificationStore<DesktopNotification>({ db, newId: () => randomUUID().replaceAll('-', '') });
  const clock = createSystemClock();
  const open = (input: { deliveryId: string }) => navigation.open(input);
  const adapter = 'native' in host ? bindDesktopNotificationChannel({ ...host.native, open }) : host.bindNative({ open });
  const channels = new Map([[channel, adapter.channel]]);
  for (const adapter of extra) channels.set(adapter.id, adapter.adapter);
  const supplemental = new Map(extra.map((adapter) => [adapter.id, adapter]));
  const service = createNotifications<DesktopNotification>({
    store, defaults, channels, localMinute, explicit: (event) => Boolean(event.scheduleDelivery),
    eligible: (input) => sources.eligible(input) && (supplemental.get(input.channel)?.eligible(input) ?? true),
    clock, scheduler: createNodeOutboxScheduler({}), random: Math.random, logger: console,
  });
  const pump = bindNotificationPump({ service, sources, now: clock.nowMs, changed, extra });
  const navigation = bindNativeOpen({ service, changed, focus, isClosed: pump.isClosed, now: clock.nowMs });
  adapter.activate();
  return { service, navigation, ...pump, changed, hasChannel: (id: string) => channels.has(id) };
}

export function registerNotificationIpc({ ipcMain, notifications, assertSender }: {
  ipcMain: Pick<IpcMain, 'handle'>;
  notifications: ReturnType<typeof createDesktopNotifications>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { service, navigation, wake, changed } = notifications;
  ipcMain.handle(notificationChannel, (event, input: unknown) => {
    assertSender({ event });
    const request = notificationRequest.parse(input);
    switch (request.action) {
      case 'inbox': return { ...service.inbox({ channel, limit: 30 }), open: navigation.current() };
      case 'preferences': return service.preferences();
      case 'save': service.savePreferences(request); wake(); return;
      case 'read': if (service.markRead({ channel, id: request.id })) changed(); return;
      case 'retry': if (service.retry({ channel, id: request.id })) { changed(); wake(); } return;
      case 'acknowledge': return navigation.acknowledge(request);
    }
  });
}
