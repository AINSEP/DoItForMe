// This ledger belongs to the optional plugin. Uninstalling the plugin leaves user data intact.
export const migration = {
  id: '0001_events',
  ddl: `CREATE TABLE IF NOT EXISTS difm_calendar_events (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL,
    all_day INTEGER NOT NULL, time_zone TEXT, location TEXT, notes TEXT,
    updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, purged INTEGER NOT NULL DEFAULT 0,
    local_only INTEGER NOT NULL DEFAULT 0, provider TEXT, remote_id TEXT, remote_etag TEXT,
    remote_updated TEXT, last_synced INTEGER, pending TEXT, notify TEXT NOT NULL DEFAULT 'none'
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS difm_calendar_remote ON difm_calendar_events (provider, remote_id)
    WHERE remote_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS difm_calendar_pending ON difm_calendar_events (pending);
  CREATE TABLE IF NOT EXISTS difm_calendar_state (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;`,
} as const;
