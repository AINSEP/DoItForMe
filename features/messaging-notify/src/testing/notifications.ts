import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { DesktopNotification } from '@difm/contracts';
import { withOwnedKernelTransaction } from '@jini-ai/db/kernel';
import { withSyncSqliteTransaction } from '@jini-ai/db/kernel/sqlite';
import { createSqlFencedOutbox } from '@jini-ai/infra/events/outbox/sql';
import { createSqliteNotificationStore, notificationOutboxTable, type NotificationChannel, type NotificationEntry, type NotificationStore } from '@jini-ai/infra/notifications';
import { migrateNotifications } from '../adapters/notification-storage.ts';

type Store = Pick<NotificationStore<DesktopNotification>, 'record' | 'list' | 'find' | 'unreadCount' | 'markRead' | 'eventForDelivery'>;

export function createMemoryNotificationReads(): Store {
  type Record = { event: DesktopNotification; readAt: number | null; deliveries: ReadonlyMap<string, string> };
  const events = new Map<string, Record>();
  let next = 0;
  const inChannel = (channel: string) => [...events.values()].filter((row) => row.deliveries.has(channel));
  return {
    record: ({ event, channels }) => {
      if (events.has(event.id)) return false;
      const deliveries = new Map(channels.map((channel) => [channel, String(++next)]));
      events.set(event.id, { event: structuredClone(event), readAt: null, deliveries });
      return true;
    },
    list: ({ channel, limit }) => inChannel(channel)
      .sort((a, b) => b.event.at - a.event.at || (a.event.id < b.event.id ? 1 : -1))
      .slice(0, limit).map(({ event, readAt }): NotificationEntry<DesktopNotification> =>
        ({ event: structuredClone(event), readAt, status: 'pending', attempts: 0 })),
    unreadCount: ({ channel }) => inChannel(channel).filter(({ readAt }) => readAt === null).length,
    find: ({ channel, id }) => structuredClone(inChannel(channel).find(({ event }) => event.id === id)?.event),
    eventForDelivery: ({ channel, deliveryId }) => structuredClone(inChannel(channel).find(({ deliveries }) => deliveries.get(channel) === deliveryId)?.event),
    markRead: ({ channel, id, at }) => {
      const rows = inChannel(channel).filter(({ event, readAt }) => readAt === null && (!id || id === event.id));
      for (const row of rows) row.readAt = at;
      return rows.length !== 0;
    },
  };
}

export async function createSqliteNotificationReadFixture(kernelFor: (db: DatabaseSync) => Parameters<typeof migrateNotifications>[0]['kernel']) {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  try {
    const kernel = kernelFor(db);
    await migrateNotifications({ db, kernel });
    let id = 0;
    const newId = () => String(++id);
    const outbox = createSqlFencedOutbox<DesktopNotification>({ kernel, table: notificationOutboxTable, createId: newId,
      runOwnedTransaction: (work) => withOwnedKernelTransaction({ kernel, work }) });
    const store = createSqliteNotificationStore<DesktopNotification>({ db, createId: newId, outbox, transaction: withSyncSqliteTransaction });
    return { store, close: () => db.close() };
  } catch (error) {
    db.close();
    throw error;
  }
}

type Sink = NotificationChannel<DesktopNotification>;

export function createNotificationDeliveryDouble({ kind = 'delivered' }: { kind?: Awaited<ReturnType<Sink['send']>>['kind'] } = {}) {
  const deliveries: Parameters<Sink['send']>[0][] = [];
  const channel: Sink = { send: async (input) => { deliveries.push(structuredClone(input)); return { kind }; } };
  return { channel, deliveries };
}

type Factory = () => { store: Store; close?: () => void };

export function runNotificationReadContractTests(factory: Factory) {
  const { store, close } = factory();
  try {
    const event: DesktopNotification = {
      id: 'result:42', name: 'task-done', severity: 'normal', at: 2000,
      title: 'Finished', body: 'Example', target: { kind: 'task', id: 'task-1' },
    };
    const channel = 'desktop';
    assert.equal(store.record({ event, channels: [channel, 'other'], now: 2000 }), true);
    assert.equal(store.record({ event: { ...event, title: 'Duplicate' }, channels: [channel], now: 3000 }), false);
    assert.deepEqual(store.find({ channel, id: event.id }), event);
    assert.equal(store.find({ channel: 'missing', id: event.id }), undefined);
    assert.deepEqual(store.eventForDelivery({ channel, deliveryId: '1' }), event);
    assert.equal(store.eventForDelivery({ channel: 'other', deliveryId: '1' }), undefined);
    assert.equal(store.unreadCount({ channel }), 1);
    assert.equal(store.markRead({ channel, id: event.id, at: 2500 }), true);
    assert.equal(store.markRead({ channel, id: event.id, at: 2600 }), false);
    assert.equal(store.unreadCount({ channel: 'other' }), 0);
    assert.deepEqual(store.list({ channel, limit: 10 }), [{ event, readAt: 2500, status: 'pending', attempts: 0 }]);
  } finally {
    close?.();
  }
}
