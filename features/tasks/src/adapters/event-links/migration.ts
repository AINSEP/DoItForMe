import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '@difm/storage/transaction';

export function migrateTaskEventLinks({ db }: { db: DatabaseSync }) {
  transaction(db, () => {
    db.exec('CREATE TABLE IF NOT EXISTS difm_task_event_link_migrations (version INTEGER PRIMARY KEY) STRICT');
    if (db.prepare('SELECT 1 FROM difm_task_event_link_migrations WHERE version = 1').get()) return;
    db.exec(`
    CREATE TABLE IF NOT EXISTS task_event_links (
      id TEXT PRIMARY KEY, paused INTEGER NOT NULL CHECK (paused IN (0, 1)), revision INTEGER NOT NULL DEFAULT 0,
      config TEXT NOT NULL CHECK (json_valid(config))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS task_incoming_events (
      id TEXT PRIMARY KEY, link_id TEXT NOT NULL REFERENCES task_event_links(id) ON DELETE CASCADE,
      duplicate_key TEXT NOT NULL, body_hash TEXT NOT NULL,
      title TEXT, details TEXT, received_at INTEGER NOT NULL, handled_at INTEGER,
      reason TEXT CHECK (reason IN ('target-unavailable', 'unusable-fields')),
      UNIQUE (link_id, duplicate_key)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS task_incoming_events_handled ON task_incoming_events(handled_at);
    CREATE TABLE IF NOT EXISTS task_event_sources (
      task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
      link_id TEXT NOT NULL, link_name TEXT NOT NULL, labels TEXT NOT NULL CHECK (json_valid(labels))
    ) STRICT;
    INSERT INTO difm_task_event_link_migrations VALUES (1) ON CONFLICT DO NOTHING;
    `);
  });
}
