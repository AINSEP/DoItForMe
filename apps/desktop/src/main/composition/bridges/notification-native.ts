import type { Notification } from 'electron';
import type { NotificationChannel } from '@difm/notifications';
import type { ChatFailureReporter, DesktopNotification } from '@difm/contracts';

export type NativeNotificationPorts = {
  Notification: typeof Notification;
  platform: NodeJS.Platform;
  development?: boolean;
  openSettings?: () => Promise<void>;
  openPost?: (url: string) => Promise<void>;
  t?: (message: string) => string;
  setWindowsAppId: (input: { id: string }) => void;
};

type Open = (input: { deliveryId: string }) => void;
import type { BindNotificationSink, DesktopDispatch, NotificationSink } from '@difm/messaging-notify/adapters';
export type NotificationHost = { native: NativeNotificationPorts } | { bindNative: BindNotificationSink };

export function notificationSink(host: NotificationHost, t?: NativeNotificationPorts['t'], report?: ChatFailureReporter): NotificationSink {
  if ('bindNative' in host) return { host: 'browser', supported: () => true, bind: host.bindNative };
  const { native } = host;
  return { host: 'electron', supported: () => native.Notification.isSupported(), openSettings: native.openSettings, openPost: native.openPost,
    bind: ({ open }) => bindDesktopNotificationChannel({ ...native, t, open, report }) };
}
const nativeBody = 'Open Do It For Me for details.';

function escapedXml({ value }: { value: string }) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function windowsToast({ id, title, body }: { id: string; title: string; body: string }) {
  return `<toast launch="type=click&amp;tag=${id}"><visual><binding template="ToastGeneric">
    <text>${escapedXml({ value: title })}</text><text>${escapedXml({ value: body })}</text></binding></visual></toast>`;
}

function showNative({ toast, release, fallback, report }: { toast: Notification; release: () => void; fallback: boolean; report?: ChatFailureReporter }): Promise<DesktopDispatch> {
  return new Promise((resolve) => {
    const finish = ({ kind }: DesktopDispatch) => {
      clearTimeout(timeout);
      toast.removeListener('show', shown);
      toast.removeListener('failed', failed);
      resolve({ kind });
    };
    const shown = () => finish({ kind: 'delivered' });
    const failed = (_event: unknown, error: unknown) => {
      release();
      if (!fallback) report?.({ operation: 'notification.native.show', error });
      finish({ kind: fallback ? 'inbox-only' : 'confirmed-no-effect' });
    };
    const timeout = setTimeout(() => finish({ kind: 'uncertain' }), 6_000);
    timeout.unref();
    toast.once('show', shown);
    toast.once('failed', failed);
    try { toast.show(); }
    catch (error) { report?.({ operation: 'notification.native.show', error }); finish({ kind: 'uncertain' }); }
  });
}

function keepClickable({ toast, live, open }: { toast: Notification; live: Set<Notification>; open: () => void }) {
  live.add(toast);
  if (live.size > 200) {
    const oldest = live.values().next().value;
    if (oldest) live.delete(oldest);
  }
  const release = () => { live.delete(toast); };
  toast.once('close', release);
  toast.once('click', () => { release(); open(); });
  return release;
}

export function bindDesktopNotificationChannel({ Notification, platform, development, setWindowsAppId, open, report, t = (key) => key }: NativeNotificationPorts & { open: Open; report?: ChatFailureReporter }) {
  const live = new Set<Notification>();
  const windows = platform === 'win32';
  const channel = {
    send: async ({ deliveryId, event }) => {
      if (!Notification.isSupported()) return { kind: 'inbox-only' };
      const title = t(event.title);
      const body = event.bannerBody ?? t(event.scheduleDelivery || event.target.kind === 'inbox' ? event.body.slice(0, 240) : nativeBody);
      const toast = new Notification({ id: deliveryId, title, body,
        ...(windows ? { toastXml: windowsToast({ id: deliveryId, title, body }) } : {}) });
      const release = keepClickable({ toast, live, open: () => open({ deliveryId }) });
      return showNative({ toast, release, report, fallback: platform === 'darwin' && development === true });
    },
  } satisfies { send: (input: Parameters<NotificationChannel<DesktopNotification>['send']>[0]) => Promise<DesktopDispatch> };
  const activate = () => {
    if (!windows) return;
    setWindowsAppId({ id: 'ai.difm.desktop' });
    Notification.handleActivation((details) => {
      if (details.type !== 'click') return;
      const deliveryId = new URLSearchParams(details.arguments).get('tag');
      if (deliveryId && /^[0-9a-f]{32}$/u.test(deliveryId)) open({ deliveryId });
    });
  };
  return { channel, activate };
}
