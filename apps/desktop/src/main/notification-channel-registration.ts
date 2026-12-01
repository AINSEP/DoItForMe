import type { NotificationChannel } from '@difm/notifications';
import type { DesktopNotification } from '../contracts/notifications.ts';

export type EnqueueNotification = (input: { event: DesktopNotification; channels?: readonly string[] }) => boolean;

export type SupplementalNotificationChannel = {
  id: string;
  adapter: NotificationChannel<DesktopNotification>;
  route(input: { event: DesktopNotification }): DesktopNotification | undefined;
  eligible(input: { event: DesktopNotification }): boolean;
  collect(input: { enqueue: EnqueueNotification }): void;
};

export function routeNotification({ enqueue, primary, extra }: {
  enqueue: EnqueueNotification; primary: string; extra: SupplementalNotificationChannel | undefined;
}): EnqueueNotification {
  return ({ event }) => {
    const routed = extra?.route({ event });
    return routed && extra ? enqueue({ event: routed, channels: [primary, extra.id] }) : enqueue({ event, channels: [primary] });
  };
}

export async function drainNotificationChannels({ drain, primary, extra }: {
  drain: (input: { channel: string }) => Promise<number>; primary: string; extra: SupplementalNotificationChannel | undefined;
}) {
  const results = await Promise.allSettled([drain({ channel: primary }), extra && drain({ channel: extra.id })]);
  return results.reduce((count, result) => {
    if (result.status === 'fulfilled') return count + (result.value ?? 0);
    console.error('[difm] Notification delivery processing failed');
    return count;
  }, 0);
}
