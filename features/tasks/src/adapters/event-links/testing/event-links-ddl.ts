/** Test-only copy of the event-link schema. migration.test.ts proves it matches the ledgered step by checksum. */
export const eventLinksDdl = `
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
`;
