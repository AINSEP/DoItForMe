/** Additive migration. The host already owns the parent tasks and task_steps tables. */
export const taskRunnerSchema = `
  CREATE TABLE IF NOT EXISTS task_attempts (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    engine TEXT NOT NULL, run_id TEXT, revision TEXT NOT NULL, at INTEGER NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('running','waiting','ready','done','skipped','failed','interrupted','rejected'))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS task_attempts_active ON task_attempts (task_id) WHERE state = 'running';
  CREATE INDEX IF NOT EXISTS task_attempts_task ON task_attempts (task_id);
  CREATE TABLE IF NOT EXISTS task_approvals (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    step_key TEXT NOT NULL, action TEXT NOT NULL CHECK (action = 'continue-task'),
    hash TEXT NOT NULL, expires_at INTEGER NOT NULL, hold INTEGER NOT NULL CHECK (hold IN (0,1)),
    state TEXT NOT NULL CHECK (state IN ('pending','approved','consumed','rejected','superseded'))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS task_approvals_open ON task_approvals (task_id) WHERE state IN ('pending','approved');
  CREATE TABLE IF NOT EXISTS task_action_receipts (
    id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL REFERENCES task_attempts(id) ON DELETE CASCADE,
    action TEXT NOT NULL, target TEXT NOT NULL, at INTEGER NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('started','succeeded','failed','unknown'))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS task_action_receipts_attempt ON task_action_receipts (attempt_id);
`;
