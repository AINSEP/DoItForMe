import { executeDdl, migrate } from '@jini-ai/db/migrate';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];

export const eventLinksMigrationId = '0001_event_links';
export const eventLinksMigrationChecksum = '6e72287e3aca2e3a06a3cf4919908a92881ed5f97082755954e5bdb20b5e870b';

/**
 * Ledgered, new tables only. Run it before the task service opens, which reads task_event_sources.
 * person_title and person_reason hold text the person wrote over an event's title or details, which is no longer outside content.
 */
export function migrateTaskEventLinks({ kernel }: { kernel: Kernel }) {
  return migrate({ kernel, ledgerTable: 'difm_tasks_event_links_migrations', steps: [
    { id: eventLinksMigrationId, checksum: eventLinksMigrationChecksum, up: async (target: Kernel) => { await executeDdl({ kernel: target, ddl: `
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
    link_id TEXT NOT NULL, link_name TEXT NOT NULL, labels TEXT NOT NULL CHECK (json_valid(labels)),
    person_title TEXT, person_reason TEXT
  ) STRICT;
` }); } },
  ] }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
