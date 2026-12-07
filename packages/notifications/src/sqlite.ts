import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';
import { outboxRequestDigest } from '@jini-ai/infra/events/outbox';
import { epoch } from './migration.js';
import type { NotificationEntry, NotificationEvent, NotificationPreferences, NotificationStore } from './types.js';

export { migrateNotifications } from './migration.js';
export { createNotificationOutbox } from './fenced-outbox.js';

type Ports = { db: DatabaseSync; newId: () => string };

function bindRecord<E extends NotificationEvent>({ db, newId }: Ports): NotificationStore<E>['record'] {
  const insert = db.prepare('INSERT INTO notifications_events (id, event, at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING');
  // A schedule or task outcome can enqueue inside its own synchronous app transaction.
  const delivery = db.prepare(`INSERT INTO notifications_fenced_outbox
    (id, scope, idempotency_key, request_digest, event_json, status, attempts, claim_token, lease_expires_at, next_attempt_at)
    VALUES (?, ?, ?, ?, ?, 'pending', 0, '', ?, ?)`);
  return ({ event, channels, now }) => transaction(db, () => {
    const encoded = JSON.stringify(event);
    const inserted = Boolean(insert.run(event.id, encoded, event.at).changes);
    if (inserted) {
      const digest = outboxRequestDigest({ request: JSON.parse(encoded) as unknown });
      const next = new Date(now).toISOString();
      for (const channel of channels) delivery.run(newId(), channel, event.id, digest, encoded, epoch, next);
    }
    return inserted;
  }, 'savepoint');
}

function bindUrgent<E extends NotificationEvent>(db: DatabaseSync): NotificationStore<E>['urgent'] {
  const severity = "json_extract(e.event, '$.severity')";
  const unread = `FROM notifications_events e JOIN notifications_fenced_outbox d ON d.idempotency_key = e.id AND d.scope = ?
    WHERE e.read_at IS NULL AND ${severity} IN ('critical', 'high')`;
  const count = db.prepare(`SELECT ${severity} AS severity, count(*) AS count ${unread} GROUP BY ${severity}`);
  const list = db.prepare(`SELECT e.event ${unread} ORDER BY ${severity}, e.at DESC, e.id DESC LIMIT ?`);
  return ({ channel, limit }) => {
    const counts = { critical: 0, high: 0 };
    for (const row of count.all(channel) as { severity: keyof typeof counts; count: number }[]) counts[row.severity] = row.count;
    return { ...counts, events: list.all(channel, limit).map(({ event }) => JSON.parse(event as string) as E) };
  };
}

function bindInbox<E extends NotificationEvent>({ db }: Ports): Pick<NotificationStore<E>, 'list' | 'find' | 'urgent' | 'unreadCount' | 'markRead' | 'eventForDelivery'> {
  const list = db.prepare(`SELECT e.event, e.read_at AS readAt, d.status, d.attempts + d.attempts_before_retry AS attempts FROM notifications_events e
    JOIN notifications_fenced_outbox d ON d.idempotency_key = e.id AND d.scope = ?
    ORDER BY e.at DESC, e.id DESC LIMIT ?`);
  const count = db.prepare(`SELECT count(*) AS unread FROM notifications_events e
    JOIN notifications_fenced_outbox d ON d.idempotency_key = e.id AND d.scope = ? WHERE e.read_at IS NULL`);
  const lookup = db.prepare(`SELECT e.event FROM notifications_events e
    JOIN notifications_fenced_outbox d ON d.idempotency_key = e.id WHERE d.scope = ? AND d.id = ?`);
  const find = db.prepare(`SELECT e.event FROM notifications_events e
    JOIN notifications_fenced_outbox d ON d.idempotency_key = e.id WHERE d.scope = ? AND e.id = ?`);
  const read = db.prepare(`UPDATE notifications_events SET read_at = ? WHERE read_at IS NULL
    AND id IN (SELECT idempotency_key FROM notifications_fenced_outbox WHERE scope = ? AND idempotency_key = coalesce(?, idempotency_key))`);
  return {
    list: ({ channel, limit }) => {
      const rows = list.all(channel, limit) as NotificationEntry<string>[];
      return rows.map(({ event, ...rest }) => ({ ...rest, event: JSON.parse(event) as E }));
    },
    unreadCount: ({ channel }) => (count.get(channel) as { unread: number }).unread,
    urgent: bindUrgent<E>(db),
    find: ({ channel, id }) => {
      const row = find.get(channel, id);
      return row && JSON.parse(row.event as string) as E;
    },
    markRead: ({ channel, id, at }) => Boolean(read.run(at, channel, id ?? null).changes),
    eventForDelivery: ({ channel, deliveryId }) => {
      const row = lookup.get(channel, deliveryId) as { event: string } | undefined;
      return row && JSON.parse(row.event) as E;
    },
  };
}

export function createSqliteNotificationStore<E extends NotificationEvent>(ports: Ports & Pick<NotificationStore<E>, 'outbox'>): NotificationStore<E> {
  const { db } = ports;
  const get = db.prepare('SELECT value FROM notifications_preferences WHERE slot = 1');
  const put = db.prepare(`INSERT INTO notifications_preferences (slot, value) VALUES (1, ?)
    ON CONFLICT(slot) DO UPDATE SET value = excluded.value`);
  const retry = db.prepare(`UPDATE notifications_fenced_outbox SET status = 'pending', next_attempt_at = ?,
    attempts_before_retry = attempts_before_retry + attempts, attempts = 0
    WHERE scope = ? AND idempotency_key = ? AND status = 'failed'`);
  return {
    outbox: ports.outbox,
    record: bindRecord<E>(ports),
    ...bindInbox<E>(ports),
    getPreferences: () => {
      const row = get.get() as { value: string } | undefined;
      return row && JSON.parse(row.value) as NotificationPreferences<E['name']>;
    },
    putPreferences: ({ preferences }) => { put.run(JSON.stringify(preferences)); },
    retry: ({ channel, id, now }) => Boolean(retry.run(new Date(now).toISOString(), channel, id).changes),
  };
}
