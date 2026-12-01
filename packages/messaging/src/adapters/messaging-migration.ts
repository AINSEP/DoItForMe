import type { DatabaseSync } from 'node:sqlite';

export function migrateMessaging({ db }: { db: Pick<DatabaseSync, 'exec'> }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS messaging_pairings (
      account_id TEXT PRIMARY KEY,
      id TEXT NOT NULL UNIQUE,
      chat_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      paired_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS messaging_cursors (
      account_id TEXT PRIMARY KEY,
      cursor INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS messaging_replies (
      pairing_id TEXT NOT NULL REFERENCES messaging_pairings(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL,
      approval_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      PRIMARY KEY (pairing_id, message_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS messaging_reply_expiry ON messaging_replies(expires_at);
  `);
}
