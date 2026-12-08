import type { DatabaseSync } from 'node:sqlite';

export const actionItemsSchemaV1 = `
  CREATE TABLE IF NOT EXISTS action_items (
    id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL UNIQUE, source_kind TEXT NOT NULL, source_id TEXT NOT NULL,
    source_title TEXT NOT NULL, title TEXT NOT NULL, owner TEXT, due_date TEXT,
    quote TEXT NOT NULL, location TEXT NOT NULL, page INTEGER, state TEXT NOT NULL DEFAULT 'pending'
      CHECK(state IN ('pending', 'approved', 'dismissed')),
    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS action_items_state ON action_items(state);
`;

export function migrateActionItemKinds(db: DatabaseSync) {
  if (db.prepare('PRAGMA table_info(action_items)').all().some(({ name }) => name === 'kind')) return;
  db.exec(`ALTER TABLE action_items ADD COLUMN kind TEXT NOT NULL DEFAULT 'todo'
    CHECK(kind IN ('todo', 'meeting-decision'))`);
}
