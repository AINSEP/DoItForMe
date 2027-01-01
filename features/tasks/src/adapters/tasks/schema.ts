import type { DatabaseSync } from 'node:sqlite';
import { taskStatuses } from '@difm/contracts';

export function initializeTasks({ db }: { db: DatabaseSync }) {
  const statuses = taskStatuses.map((status) => "'" + status + "'").join(', ');
  db.exec(`
    CREATE TABLE IF NOT EXISTS task_types (
      id TEXT PRIMARY KEY, plugin_id TEXT NOT NULL, definition TEXT NOT NULL CHECK (json_valid(definition))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, type_id TEXT NOT NULL REFERENCES task_types(id),
      title TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN (${statuses})),
      fields TEXT NOT NULL CHECK (json_valid(fields)), source_url TEXT, reason TEXT, evidence TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS tasks_type_status ON tasks(type_id, status);
    -- Keep incoming links as blockers when the prerequisite is permanently deleted.
    CREATE TABLE IF NOT EXISTS task_dependencies (
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      dependency_id TEXT NOT NULL, PRIMARY KEY (task_id, dependency_id), CHECK (task_id <> dependency_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS task_dependencies_prerequisite ON task_dependencies(dependency_id);
    CREATE TABLE IF NOT EXISTS task_steps (
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, key TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('todo','doing','waiting-on-you','done','failed')),
      attempt INTEGER NOT NULL DEFAULT 0, notes TEXT, PRIMARY KEY (task_id, key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS task_artifacts (
      id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, kind TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('draft','approved')), content TEXT NOT NULL, file_ref TEXT, created_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS task_artifacts_task ON task_artifacts(task_id);
    CREATE TABLE IF NOT EXISTS task_events (
      id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      at TEXT NOT NULL, actor TEXT NOT NULL CHECK (actor IN ('user','agent')), message TEXT NOT NULL, evidence TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS task_events_task ON task_events(task_id);
    CREATE TABLE IF NOT EXISTS saved_answers (
      scope TEXT NOT NULL, key TEXT NOT NULL, answer TEXT NOT NULL, PRIMARY KEY (scope, key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS site_notes (
      domain TEXT PRIMARY KEY, notes TEXT NOT NULL, updated_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS facts (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, source TEXT NOT NULL
    ) STRICT;
  `);
  migrateTaskColumns(db);
}

function migrateTaskColumns(db: DatabaseSync) {
  if (!db.prepare('PRAGMA table_info(task_events)').all().some(({ name }) => name === 'activity')) {
    db.exec('ALTER TABLE task_events ADD COLUMN activity TEXT CHECK (activity IS NULL OR json_valid(activity))');
  }
  const columns = db.prepare('PRAGMA table_info(tasks)').all();
  if (!columns.some(({ name }) => name === 'browser_access')) {
    db.exec("ALTER TABLE tasks ADD COLUMN browser_access TEXT NOT NULL DEFAULT 'read-only' CHECK (browser_access IN ('read-only', 'full', 'none'))");
  }
}
