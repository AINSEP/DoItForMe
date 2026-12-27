import type { NotificationChannel } from '@jini-ai/infra/notifications';
import type { ChatFailureReporter, DesktopNotification } from '@difm/contracts';

export type EnqueueNotification = (input: { event: DesktopNotification; channels?: readonly string[] }) => boolean;

export type SupplementalNotificationChannel = {
  id: string;
  adapter: NotificationChannel<DesktopNotification>;
  route(input: { event: DesktopNotification }): DesktopNotification | undefined;
  eligible(input: { event: DesktopNotification }): boolean;
  collect(input: { enqueue: EnqueueNotification }): void;
};

export function routeNotification({ enqueue, primary, extra }: {
  enqueue: EnqueueNotification; primary: string; extra: readonly SupplementalNotificationChannel[];
}): EnqueueNotification {
  return ({ event }) => {
    let current = event;
    const channels = [primary];
    for (const adapter of extra) {
      const routed = adapter.route({ event: current });
      if (routed) { current = routed; channels.push(adapter.id); }
    }
    return enqueue({ event: current, channels });
  };
}

export async function drainNotificationChannels({ drain, primary, extra, report }: {
  drain: (input: { channel: string }) => Promise<number>; primary: string; extra: readonly SupplementalNotificationChannel[]; report?: ChatFailureReporter;
}) {
  const results = await Promise.allSettled([drain({ channel: primary }), ...extra.map(({ id }) => drain({ channel: id }))]);
  return results.reduce((count, result) => {
    if (result.status === 'fulfilled') return count + (result.value ?? 0);
    report?.({ operation: 'notification.drain', error: result.reason });
    return count;
  }, 0);
}
