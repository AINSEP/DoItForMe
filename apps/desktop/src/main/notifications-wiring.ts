import { userCall, type DesktopRegistry } from './commands/service.ts';
import { emptyInput, registerAction } from './commands/actions.ts';
import { redactError, redactSecrets } from '../contracts/redaction.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createNotifications } from '@difm/notifications';
import { createSqliteNotificationStore, migrateNotifications } from '@difm/notifications/sqlite';
import { createNodeOutboxScheduler } from '@jini-ai/infra/events/outbox';
import { createSystemClock } from '@jini-ai/platform/system';
import { z } from 'zod';
import { notificationChannel, notificationRequest, testNotificationInput, type DesktopNotification, type DesktopNotificationPreferences,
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
    }).catch((error: unknown) => console.error('[difm] Notification processing failed', redactError(error))).finally(() => { pending = undefined; });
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
  const request = (action: { target: DesktopNotification['target'] } | { dismiss: true }) => {
    current = { token: randomUUID(), ...action };
    changed();
  };
  return {
    current: () => current,
    setOpen: (open: boolean) => request(open ? { target: { kind: 'inbox' } } : { dismiss: true }),
    openTarget: (target: DesktopNotification['target']) => request({ target }),
    acknowledge: ({ token }: { token: string }) => { if (current?.token === token) current = null; },
    open: ({ deliveryId }: { deliveryId: string }) => {
      const at = now();
      if (isClosed() || (last?.deliveryId === deliveryId && at - last.at < 500)) return;
      const event = service.eventForDelivery({ channel, deliveryId });
      if (!event) return;
      last = { deliveryId, at };
      if (event.target.kind !== 'inbox') service.markRead({ id: event.id, channel });
      focus();
      request({ target: event.target });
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
  const supplemental = new Map(extra.map((adapter) => [adapter.id, adapter]));
  const service = createNotifications<DesktopNotification>({
    store, defaults, channels, localMinute, explicit: (event) => Boolean(event.scheduleDelivery) || event.target.kind === 'inbox',
    eligible: (input) => sources.eligible(input) && (supplemental.get(input.channel)?.eligible(input) ?? true),
    clock, scheduler: createNodeOutboxScheduler({}), random: Math.random, logger: console,
  });
  const pump = bindNotificationPump({ service, sources, now: clock.nowMs, changed, extra });
  const navigation = bindNativeOpen({ service, changed, focus, isClosed: pump.isClosed, now: clock.nowMs });
  const test = ({ title, body }: z.output<typeof testNotificationInput>) => {
    const id = 'test:' + randomUUID();
    service.enqueue({ channels: [channel], event: {
      id, name: 'schedule-finished', at: clock.nowMs(), target: { kind: 'inbox' },
      title: title ? redactSecrets({ input: title }) : 'Test notification',
      body: body ? redactSecrets({ input: body }) : 'This is what a notification looks like.',
    } });
    changed();
    pump.wake();
    return { id };
  };
  adapter.activate();
  return { service, navigation, ...pump, changed, test, hasChannel: (id: string) => channels.has(id) };
}

export function registerNotificationIpc({ ipcMain, notifications, assertSender, registry }: {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>;
  notifications: ReturnType<typeof createDesktopNotifications>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { service, navigation, wake, changed } = notifications;
  const [, preferences, save, read, retry, acknowledge] = notificationRequest.options;
  registerAction(registry, { id: 'notification.inbox', description: 'Read the desktop notification inbox.', input: emptyInput, risk: 'read',
    apply: (_, caller) => ({ ...service.inbox({ channel, limit: 30 }), ...(caller.actor === 'user' && { open: navigation.current() }) }),
  });
  registerAction(registry, { id: 'notification.setOpen', description: 'Open or close the notification bell popover.',
    input: z.strictObject({ open: z.boolean() }), risk: 'local-reversible', apply: ({ open }) => navigation.setOpen(open) });
  registerAction(registry, { id: 'notification.open', description: 'Open the task or schedule run linked to a notification from notification.inbox.',
    input: retry.omit({ action: true }), risk: 'local-reversible', apply: ({ id }) => {
      const entry = service.inbox({ channel, limit: 30 }).entries.find(({ event }) => event.id === id);
      if (!entry) throw new Error('Notification not found.');
      const { target } = entry.event;
      if (target.kind !== 'inbox') service.markRead({ channel, id });
      navigation.openTarget(target);
    } });
  registerAction(registry, { id: 'notification.preferences', description: 'Read notification preferences and quiet hours.',
    input: preferences.omit({ action: true }), risk: 'read', background: true, apply: service.preferences });
  registerAction(registry, { id: 'notification.save', description: 'Change desktop notification triggers or local quiet hours. Omitted preferences are preserved.',
    input: save.omit({ action: true }), risk: 'local-reversible', background: true, apply: ({ preferences }) => {
      const previous = service.preferences();
      service.savePreferences({ preferences: {
        triggers: { ...previous.triggers, ...preferences.triggers },
        quietHours: preferences.quietHours === undefined ? previous.quietHours : preferences.quietHours,
      } });
      changed();
      wake();
    } });
  registerAction(registry, { id: 'notification.read', description: 'Mark a desktop notification read, or all when ID is omitted.', input: read.omit({ action: true }),
    risk: 'local-reversible', apply: ({ id }) => { if (service.markRead({ channel, id })) changed(); } });
  registerAction(registry, { id: 'notification.retry', description: 'Retry a failed desktop notification delivery.',
    approvalCopy: { title: 'Retry delivery', summary: 'Review the details before allowing this action.', actionVerb: 'Retry delivery' }, input: retry.omit({ action: true }),
    risk: 'external', apply: ({ id }) => { if (service.retry({ channel, id })) { changed(); wake(); } } });
  registerAction(registry, { id: 'notification.acknowledge', description: 'Acknowledge a desktop notification navigation request.',
    input: acknowledge, risk: 'local-reversible', uiOnly: true, apply: navigation.acknowledge });
  registerAction(registry, { id: 'notification.test', description: 'Send a test notification to the DIFM bell immediately. Optionally supply a title and message body. Use this to demo notifications without creating a schedule.',
    input: testNotificationInput, risk: 'local-reversible', apply: notifications.test });
  ipcMain.handle(notificationChannel, async (event, input: unknown) => {
    assertSender({ event });
    const request = notificationRequest.parse(input);
    const { action, ...fields } = request;
    const result = await registry.invoke('notification.' + action, action === 'acknowledge' ? request : fields, userCall());
    return result ?? undefined;
  });
}
