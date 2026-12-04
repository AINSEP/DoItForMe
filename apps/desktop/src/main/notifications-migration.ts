import type { DatabaseSync } from 'node:sqlite';

const taskKind = `CASE NEW.status WHEN 'done' THEN 'task-done' ELSE 'task-waiting' END`;
const appendTaskStatus = `INSERT INTO notifications_desktop_events (name, task_id) VALUES (${taskKind}, NEW.id);`;
const appendStepState = `INSERT INTO notifications_desktop_events (name, task_id)
  SELECT CASE NEW.state WHEN 'failed' THEN 'task-failed' ELSE 'task-waiting' END, NEW.task_id
  WHERE NOT EXISTS (SELECT 1 FROM task_attempts WHERE task_id = NEW.task_id AND state = 'running');`;

export function migrateDesktopNotificationSources({ db }: { db: DatabaseSync }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS notifications_desktop_events (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      task_id TEXT,
      run_sequence INTEGER,
      severity TEXT,
      at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
      CHECK ((task_id IS NULL) <> (run_sequence IS NULL))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS notifications_approval_expiries ON task_approvals(expires_at)
      WHERE state IN ('pending', 'approved');
    CREATE TRIGGER IF NOT EXISTS notifications_task_status AFTER UPDATE OF status ON tasks
      WHEN NEW.status <> OLD.status AND NEW.status IN ('waiting-on-you', 'ready-to-submit', 'done')
      BEGIN ${appendTaskStatus} END;
    CREATE TRIGGER IF NOT EXISTS notifications_step_created AFTER INSERT ON task_steps
      WHEN NEW.state IN ('waiting-on-you', 'failed')
      BEGIN ${appendStepState} END;
    CREATE TRIGGER IF NOT EXISTS notifications_step_state AFTER UPDATE OF state ON task_steps
      WHEN NEW.state <> OLD.state AND NEW.state IN ('waiting-on-you', 'failed')
      BEGIN ${appendStepState} END;
    CREATE TRIGGER IF NOT EXISTS notifications_task_failed AFTER UPDATE OF state ON task_attempts
      WHEN OLD.state = 'running' AND NEW.state IN ('failed', 'interrupted')
      BEGIN
        INSERT INTO notifications_desktop_events (name, task_id) VALUES ('task-failed', NEW.task_id);
      END;
    CREATE TRIGGER IF NOT EXISTS notifications_schedule_finished AFTER UPDATE OF status ON scheduler_runs
      WHEN OLD.status = 'running' AND NEW.status IN ('succeeded', 'failed', 'limited', 'interrupted')
      BEGIN
        INSERT INTO notifications_desktop_events (name, run_sequence, at)
        VALUES ('schedule-finished', NEW.sequence, NEW.finished_at);
      END;
  `);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('notifications_desktop_events') WHERE name = 'severity'").get()) {
    db.exec('ALTER TABLE notifications_desktop_events ADD COLUMN severity TEXT');
  }
}
