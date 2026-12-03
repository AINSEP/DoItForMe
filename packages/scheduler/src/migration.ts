import type { DatabaseSync } from 'node:sqlite';

export function migrateScheduler({ db }: { db: DatabaseSync }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS scheduler_schedules (
      id TEXT PRIMARY KEY,
      input TEXT NOT NULL,
      next_at INTEGER,
      deleted INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS scheduler_due ON scheduler_schedules(next_at, id)
      WHERE deleted = 0 AND next_at IS NOT NULL;
    CREATE TABLE IF NOT EXISTS scheduler_runs (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      schedule_id TEXT NOT NULL REFERENCES scheduler_schedules(id),
      schedule_name TEXT NOT NULL,
      trigger TEXT NOT NULL,
      slot_at INTEGER,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      tokens INTEGER NOT NULL,
      cost_micros INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS scheduler_history ON scheduler_runs(schedule_id, sequence DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS scheduler_running ON scheduler_runs(schedule_id) WHERE status = 'running';
    CREATE TABLE IF NOT EXISTS scheduler_run_entries (
      run_id TEXT NOT NULL REFERENCES scheduler_runs(id),
      text TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS scheduler_entries ON scheduler_run_entries(run_id);
  `);
  migrateSlotClaims(db);
}

function migrateSlotClaims(db: DatabaseSync) {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'scheduler_slot_claims'").get()) {
      db.exec(`
        CREATE TABLE scheduler_slot_claims (
          schedule_id TEXT NOT NULL REFERENCES scheduler_schedules(id) ON DELETE CASCADE,
          slot_at INTEGER NOT NULL,
          PRIMARY KEY (schedule_id, slot_at)
        ) STRICT, WITHOUT ROWID;
        INSERT INTO scheduler_slot_claims (schedule_id, slot_at)
          SELECT DISTINCT schedule_id, slot_at FROM scheduler_runs WHERE slot_at IS NOT NULL;
      `);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
