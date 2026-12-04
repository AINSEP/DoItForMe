import { processFencedOutbox, type OutboxWorkerArgs } from '@jini-ai/infra/events/outbox';
import type { NotificationChannel, NotificationEvent, NotificationPreferences, NotificationStore, QuietHours } from './types.js';

type WorkerPorts<E extends NotificationEvent> = Pick<OutboxWorkerArgs<E>, 'clock' | 'scheduler' | 'random' | 'logger'>;

type Ports<E extends NotificationEvent> = WorkerPorts<E> & {
  store: NotificationStore<E>;
  defaults: NotificationPreferences<E['name']>;
  channels: ReadonlyMap<string, NotificationChannel<E>>;
  localMinute: (input: { at: number }) => number;
  explicit?: (event: E) => boolean;
  eligible: (input: { event: E; channel: string; at: number }) => boolean;
};

function minutes({ time }: { time: string }) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

function isQuiet({ hours, minute }: { hours: QuietHours | null; minute: number }) {
  if (!hours) return false;
  const start = minutes({ time: hours.start });
  const end = minutes({ time: hours.end });
  return start <= end ? minute >= start && minute < end : minute >= start || minute < end;
}

function isEnabled({ name, triggers }: { name: string; triggers: Readonly<Partial<Record<string, boolean>>> }) {
  return triggers[name] === true;
}

function bindDrain<E extends NotificationEvent>({ store, channels, eligible, localMinute, ...ports }: Ports<E> & {
  preferences: () => NotificationPreferences<E['name']>;
}) {
  return async ({ channel }: { channel: string }) => {
    const transport = channels.get(channel);
    if (!transport) throw new Error('This notification channel is unavailable.');
    const { clock, preferences } = ports;
    const isQuietNow = () => isQuiet({ hours: preferences().quietHours, minute: localMinute({ at: clock.nowMs() }) });
    let recovered = 0;
    const claimed = await processFencedOutbox({
      ...ports, scope: channel, outbox: {
        ...store.outbox,
        recoverExpired: async (input) => {
          recovered = await store.outbox.recoverExpired(input);
          return recovered;
        },
        claimReady: async (input) => isQuietNow() ? [] : store.outbox.claimReady(input),
      },
      authorize: async ({ claim }) => (ports.explicit?.(claim.event) || isEnabled({ name: claim.event.name, triggers: preferences().triggers }))
        && eligible({ event: claim.event, channel, at: clock.nowMs() }),
      dispatch: ({ claim }) => transport.send({ deliveryId: claim.id, event: claim.event }),
    }, { batchSize: 1, deliveryTimeoutMs: 8_000, claimLeaseMs: 120_000 });
    return claimed + recovered;
  };
}

export function createNotifications<E extends NotificationEvent>(ports: Ports<E>) {
  const { store, clock, channels, defaults } = ports;
  const preferences = () => {
    const saved = store.getPreferences();
    return saved ? { ...saved, triggers: { ...defaults.triggers, ...saved.triggers } } : defaults;
  };
  return {
    preferences,
    savePreferences: store.putPreferences,
    enqueue: ({ event, channels: selected }: { event: E; channels?: readonly string[] }) => {
      const explicit = ports.explicit?.(event);
      if (!explicit && !isEnabled({ name: event.name, triggers: preferences().triggers })) return false;
      const registered = [...channels.keys()];
      const targets = explicit && selected ? selected : registered.filter((channel) => !selected || selected.includes(channel));
      if (selected && !targets.length) return false;
      return store.record({ event, channels: targets, now: clock.nowMs() });
    },
    drain: bindDrain({ ...ports, preferences }),
    inbox: ({ channel, limit }: { channel: string; limit: number }) => ({
      entries: store.list({ channel, limit }),
      unread: store.unreadCount({ channel }),
    }),
    markRead: (input: { channel: string; id?: string }) => store.markRead({ ...input, at: clock.nowMs() }),
    find: store.find,
    urgent: store.urgent,
    eventForDelivery: store.eventForDelivery,
    retry: (input: { channel: string; id: string }) => store.retry({ ...input, now: clock.nowMs() }),
  };
}
