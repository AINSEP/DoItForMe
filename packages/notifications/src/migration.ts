import type { DatabaseSync } from 'node:sqlite';

export function migrateNotifications({ db }: { db: DatabaseSync }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS notifications_events (
      id TEXT PRIMARY KEY,
      event TEXT NOT NULL CHECK (json_valid(event)),
      at INTEGER NOT NULL,
      read_at INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS notifications_recent ON notifications_events(at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS notifications_unread ON notifications_events(id) WHERE read_at IS NULL;
    UPDATE notifications_events SET event = json_set(event, '$.severity', 'normal')
      WHERE json_type(event, '$.severity') IS NULL;
    CREATE INDEX IF NOT EXISTS notifications_urgent ON notifications_events(json_extract(event, '$.severity'), at DESC, id DESC)
      WHERE read_at IS NULL AND json_extract(event, '$.severity') IN ('critical', 'high');
    CREATE TABLE IF NOT EXISTS notifications_outbox (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES notifications_events(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','leased','dispatching','delivered','denied','failed','uncertain')),
      attempts INTEGER NOT NULL DEFAULT 0,
      attempts_at_retry INTEGER NOT NULL DEFAULT 0,
      next_at INTEGER NOT NULL,
      claim_token TEXT,
      lease_expires_at INTEGER,
      UNIQUE (event_id, channel)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS notifications_due ON notifications_outbox(channel, next_at, id) WHERE status = 'pending';
    CREATE INDEX IF NOT EXISTS notifications_expiring ON notifications_outbox(channel, lease_expires_at, id)
      WHERE status IN ('leased','dispatching');
    CREATE TABLE IF NOT EXISTS notifications_preferences (
      slot INTEGER PRIMARY KEY CHECK (slot = 1),
      value TEXT NOT NULL CHECK (json_valid(value))
    ) STRICT;
  `);
}
