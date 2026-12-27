import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';

type Kernel = Parameters<typeof migrate>[0]['kernel'];

function step(id: string, ddl: string) {
  return { id, checksum: sourceChecksum({ text: ddl }), up: (kernel: Kernel) => executeDdl({ kernel, ddl }) };
}

const options = { appName: 'DIFM Calendar', atomicity: 'batch', historyCheck: 'ordered-prefix' } as const;

// This ledger belongs to the optional plugin. Uninstalling the plugin leaves user data intact.
export function calendarSteps() {
  return [
    step('0001_events', `CREATE TABLE IF NOT EXISTS difm_calendar_events (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL,
    all_day INTEGER NOT NULL, time_zone TEXT, location TEXT, notes TEXT,
    updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, purged INTEGER NOT NULL DEFAULT 0,
    local_only INTEGER NOT NULL DEFAULT 0, provider TEXT, remote_id TEXT, remote_etag TEXT,
    remote_updated TEXT, last_synced INTEGER, pending TEXT, notify TEXT NOT NULL DEFAULT 'none'
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS difm_calendar_remote ON difm_calendar_events (provider, remote_id)
    WHERE remote_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS difm_calendar_pending ON difm_calendar_events (pending);
  CREATE TABLE IF NOT EXISTS difm_calendar_state (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;`),
    step('0002_local_events_only', `DROP INDEX IF EXISTS difm_calendar_remote;
  DROP INDEX IF EXISTS difm_calendar_pending;
  DROP TABLE IF EXISTS difm_calendar_state;
  ALTER TABLE difm_calendar_events DROP COLUMN purged;
  ALTER TABLE difm_calendar_events DROP COLUMN local_only;
  ALTER TABLE difm_calendar_events DROP COLUMN provider;
  ALTER TABLE difm_calendar_events DROP COLUMN remote_id;
  ALTER TABLE difm_calendar_events DROP COLUMN remote_etag;
  ALTER TABLE difm_calendar_events DROP COLUMN remote_updated;
  ALTER TABLE difm_calendar_events DROP COLUMN last_synced;
  ALTER TABLE difm_calendar_events DROP COLUMN pending;
  ALTER TABLE difm_calendar_events DROP COLUMN notify;`),
    step('0003_source_visibility', `CREATE TABLE difm_calendar_visibility (
    source TEXT PRIMARY KEY CHECK (source IN ('task', 'event', 'schedule')),
    visible INTEGER NOT NULL CHECK (visible IN (0, 1))
  ) STRICT;`),
  ];
}

export async function migrateCalendar(source: Parameters<typeof sqliteKernel>[0]['source']) {
  // The migration runner and kernel must share the transaction owner in the bundled module.
  const kernel = sqliteKernel({ source });
  await migrate({ kernel, ledgerTable: 'difm_calendar_migrations', steps: [...calendarSteps()] }, options);
}

// A second ledger: released apps refuse to open the Calendar when the first one has a step they do not know.
export async function migrateCalendarCarry(source: Parameters<typeof sqliteKernel>[0]['source']) {
  const kernel = sqliteKernel({ source });
  await migrate({ kernel, ledgerTable: 'difm_calendar_carry_migrations', steps: [
    step('0001_carry_marker', `CREATE TABLE difm_calendar_carry (
    workspace_id TEXT PRIMARY KEY, finished_at TEXT NOT NULL, old_rows INTEGER NOT NULL,
    newest_updated TEXT, refused INTEGER NOT NULL, refused_events TEXT NOT NULL
  ) STRICT;`),
    step('0002_legacy_snapshot', 'ALTER TABLE difm_calendar_carry ADD COLUMN legacy_snapshot TEXT;'),
  ] }, options);
}
