import type { DatabaseSync } from 'node:sqlite';
import { bindOutbox } from './sqlite-outbox.js';
import type { NotificationEntry, NotificationEvent, NotificationPreferences, NotificationStore } from './types.js';

export { migrateNotifications } from './migration.js';

type Ports = { db: DatabaseSync; newId: () => string };

function bindRecord<E extends NotificationEvent>({ db, newId }: Ports): NotificationStore<E>['record'] {
  const insert = db.prepare('INSERT INTO notifications_events (id, event, at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING');
  const delivery = db.prepare("INSERT INTO notifications_outbox (id, event_id, channel, status, next_at) VALUES (?, ?, ?, 'pending', ?)");
  return ({ event, channels, now }) => {
    db.exec('SAVEPOINT notifications_record');
    try {
      const inserted = Boolean(insert.run(event.id, JSON.stringify(event), event.at).changes);
      if (inserted) {
        for (const channel of channels) delivery.run(newId(), event.id, channel, now);
      }
      db.exec('RELEASE notifications_record');
      return inserted;
    } catch (error) {
      db.exec('ROLLBACK TO notifications_record; RELEASE notifications_record');
      throw error;
    }
  };
}

function bindUrgent<E extends NotificationEvent>(db: DatabaseSync): NotificationStore<E>['urgent'] {
  const severity = "json_extract(e.event, '$.severity')";
  const unread = `FROM notifications_events e JOIN notifications_outbox d ON d.event_id = e.id AND d.channel = ?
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
  const list = db.prepare(`SELECT e.event, e.read_at AS readAt, d.status, d.attempts FROM notifications_events e
    JOIN notifications_outbox d ON d.event_id = e.id AND d.channel = ?
    ORDER BY e.at DESC, e.id DESC LIMIT ?`);
  const count = db.prepare(`SELECT count(*) AS unread FROM notifications_events e
    JOIN notifications_outbox d ON d.event_id = e.id AND d.channel = ? WHERE e.read_at IS NULL`);
  const lookup = db.prepare(`SELECT e.event FROM notifications_events e
    JOIN notifications_outbox d ON d.event_id = e.id WHERE d.channel = ? AND d.id = ?`);
  const find = db.prepare(`SELECT e.event FROM notifications_events e
    JOIN notifications_outbox d ON d.event_id = e.id WHERE d.channel = ? AND e.id = ?`);
  const read = db.prepare(`UPDATE notifications_events SET read_at = ? WHERE read_at IS NULL
    AND id IN (SELECT event_id FROM notifications_outbox WHERE channel = ? AND event_id = coalesce(?, event_id))`);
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

export function createSqliteNotificationStore<E extends NotificationEvent>(ports: Ports): NotificationStore<E> {
  const { db } = ports;
  const get = db.prepare('SELECT value FROM notifications_preferences WHERE slot = 1');
  const put = db.prepare(`INSERT INTO notifications_preferences (slot, value) VALUES (1, ?)
    ON CONFLICT(slot) DO UPDATE SET value = excluded.value`);
  const retry = db.prepare(`UPDATE notifications_outbox SET status = 'pending', next_at = ?, attempts_at_retry = attempts
    WHERE channel = ? AND event_id = ? AND status = 'failed'`);
  return {
    outbox: bindOutbox<E>(ports),
    record: bindRecord<E>(ports),
    ...bindInbox<E>(ports),
    getPreferences: () => {
      const row = get.get() as { value: string } | undefined;
      return row && JSON.parse(row.value) as NotificationPreferences<E['name']>;
    },
    putPreferences: ({ preferences }) => { put.run(JSON.stringify(preferences)); },
    retry: ({ channel, id, now }) => Boolean(retry.run(now, channel, id).changes),
  };
}
