import { userCall, type DesktopRegistry } from './commands/service.ts';
import { emptyInput, jsonOutput, command } from './commands/actions.ts';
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
  type NotificationPermission, type NotificationOpen } from '../contracts/notifications.ts';
import { externalLink } from '../contracts/external-link.ts';
import { bindDesktopNotificationChannel, type NativeNotificationPorts } from './desktop-notification-adapter.ts';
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

function watchPostLink(event: DesktopNotification, postIndex?: number) {
  const posts = event.watchPosts ?? [];
  const url = postIndex === undefined ? posts.find((post) => post.url)?.url : posts[postIndex]?.url;
  const link = url ? externalLink(url) : undefined;
  if (postIndex !== undefined && !link) throw new Error('This notification has no link for that post.');
  return link;
}

function bindNativeOpen({ service, changed, focus, isClosed, now, openPost }: {
  service: Service; changed: () => void; focus: () => void; isClosed: () => boolean; now: () => number; openPost?: (url: string) => Promise<void>;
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
      void openPost(post.href).catch(() => { focus(); request({ target: event.target }); });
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
  const native = 'native' in host ? host.native : undefined;
  const navigation = bindNativeOpen({ service, changed, focus, isClosed: pump.isClosed, now: clock.nowMs, openPost: native?.openPost });
  const permission = (): NotificationPermission => ({
    host: native ? 'electron' : 'browser', supported: native ? native.Notification.isSupported() : true,
    permission: 'unknown', settingsAvailable: Boolean(native?.openSettings),
  });
  const openSettings = async () => {
    await native?.openSettings?.();
    return { opened: Boolean(native?.openSettings) };
  };
  const test = ({ title, body }: z.output<typeof testNotificationInput>) => {
    const id = 'test:' + randomUUID();
    service.enqueue({ channels: [channel], event: {
      id, name: 'schedule-finished', severity: 'low', at: clock.nowMs(), target: { kind: 'inbox' },
      title: title ? redactSecrets({ input: title }) : 'Test notification',
      body: body ? redactSecrets({ input: body }) : 'This is what a notification looks like.',
    } });
    changed();
    pump.wake();
    return { id };
  };
  adapter.activate();
  return { service, navigation, ...pump, changed, test, permission, openSettings, hasChannel: (id: string) => channels.has(id) };
}

function registerNotificationPermission(registry: DesktopRegistry, notifications: ReturnType<typeof createDesktopNotifications>) {
  registry.register(command({ output: jsonOutput, id: 'notification.permission', description: 'Read desktop notification support and permission when available. Electron can report support. Unknown permission means the operating system settings must be checked.',
    input: emptyInput, risk: 'read', apply: notifications.permission }));
  registry.register(command({ output: jsonOutput, id: 'notification.openSettings', description: 'Open system notification settings on macOS or Windows. Ask the user to enable Allow Notifications for Do It For Me; only they can grant OS permission. In browser mode use Settings → Notifications to enable browser alerts.',
    input: emptyInput, risk: 'local-reversible', apply: notifications.openSettings }));
}

export function registerNotificationIpc({ ipcMain, notifications, assertSender, registry }: {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>;
  notifications: ReturnType<typeof createDesktopNotifications>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { service, navigation, wake, changed } = notifications;
  const [, preferences, save, read, retry, acknowledge] = notificationRequest.options;
  registry.register(command({ output: jsonOutput, id: 'notification.inbox', description: 'Read the desktop notification inbox.', input: emptyInput, risk: 'read',
    apply: (_, caller) => ({ ...service.inbox({ channel, limit: 30 }), ...(caller.actor === 'user' && { open: navigation.current() }) }),
  }));
  registry.register(command({ output: jsonOutput, id: 'notification.setOpen', description: 'Open or close the notification bell popover.',
    input: z.strictObject({ open: z.boolean() }), risk: 'local-reversible', apply: ({ open }) => navigation.setOpen(open) }));
  registry.register(command({ output: jsonOutput, id: 'notification.open', description: 'Open the post, task, or schedule run linked to a notification by ID from dashboard.get or notification.inbox. For a particular watch post, supply its zero-based postIndex in watchPosts.',
    input: retry.omit({ action: true }).extend({ postIndex: z.number().int().min(0).max(1999).optional() }), risk: 'local-reversible', apply: ({ id, postIndex }) => {
      const entry = service.find({ channel, id });
      if (!entry) throw new Error('Notification not found.');
      navigation.openTarget(entry, postIndex);
      const { target } = entry;
      if (target.kind !== 'inbox' && service.markRead({ channel, id })) changed();
    } }));
  registry.register(command({ output: jsonOutput, id: 'notification.preferences', description: 'Read notification preferences and quiet hours.',
    input: preferences.omit({ action: true }), risk: 'read', background: true, apply: service.preferences }));
  registry.register(command({ output: jsonOutput, id: 'notification.save', description: 'Change desktop notification triggers or local quiet hours. Omitted preferences are preserved.',
    input: save.omit({ action: true }), risk: 'local-reversible', background: true, apply: ({ preferences }) => {
      const previous = service.preferences();
      service.savePreferences({ preferences: {
        triggers: { ...previous.triggers, ...preferences.triggers },
        quietHours: preferences.quietHours === undefined ? previous.quietHours : preferences.quietHours,
      } });
      changed();
      wake();
    } }));
  registry.register(command({ output: jsonOutput, id: 'notification.read', description: 'Mark a desktop notification read, or all when ID is omitted.', input: read.omit({ action: true }),
    risk: 'local-reversible', apply: ({ id }) => { if (service.markRead({ channel, id })) changed(); } }));
  registry.register(command({ output: jsonOutput, id: 'notification.retry', description: 'Retry a failed desktop notification delivery.',
    approvalCopy: { title: 'Retry delivery', summary: 'Review the details before allowing this action.', actionVerb: 'Retry delivery' }, input: retry.omit({ action: true }),
    risk: 'external', apply: ({ id }) => { if (service.retry({ channel, id })) { changed(); wake(); } } }));
  registry.register(command({ output: jsonOutput, id: 'notification.acknowledge', description: 'Acknowledge a desktop notification navigation request.',
    input: acknowledge, risk: 'local-reversible', uiOnly: true, apply: navigation.acknowledge }));
  registerNotificationPermission(registry, notifications);
  registry.register(command({ output: jsonOutput, id: 'notification.test', description: 'Send a test notification to the DIFM bell immediately. Optionally supply a title and message body. Use this to demo notifications without creating a schedule.',
    input: testNotificationInput, risk: 'local-reversible', apply: notifications.test }));
  ipcMain.handle(notificationChannel, async (event, input: unknown) => {
    assertSender({ event });
    const request = notificationRequest.parse(input);
    const { action, ...fields } = request;
    const result = await registry.invoke('notification.' + action, action === 'acknowledge' ? request : fields, userCall());
    return result ?? undefined;
  });
}
