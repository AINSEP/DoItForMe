import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];

export const goalsDdl = `
  CREATE TABLE IF NOT EXISTS task_goals (
    id TEXT PRIMARY KEY, scope_id TEXT NOT NULL, subject_kind TEXT NOT NULL CHECK (subject_kind IN ('task','chat')), subject_id TEXT NOT NULL,
    objective TEXT NOT NULL, checks_json TEXT NOT NULL, max_attempts INTEGER NOT NULL, attempts_used INTEGER NOT NULL,
    deadline_at INTEGER, state TEXT NOT NULL CHECK (state IN ('active','checking','continuing','met','exhausted','blocked','cancelled')),
    stop_reason TEXT, revision INTEGER NOT NULL, created_by TEXT NOT NULL CHECK (created_by IN ('user','agent')),
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS task_goals_live_subject ON task_goals (scope_id, subject_kind, subject_id)
    WHERE state IN ('active','checking','continuing','blocked');
  CREATE TABLE IF NOT EXISTS task_goal_attempts (
    goal_id TEXT NOT NULL, attempt_no INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('initial','continuation')),
    reserved_at INTEGER NOT NULL, claimed_at INTEGER, claimed_by TEXT, task_attempt_id TEXT, finished_at INTEGER, outcome TEXT,
    PRIMARY KEY (goal_id, attempt_no)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS task_goal_checks (
    goal_id TEXT NOT NULL, attempt_no INTEGER NOT NULL, check_index INTEGER NOT NULL, passed INTEGER,
    summary TEXT NOT NULL CHECK (length(summary) <= 200), evidence_json TEXT NOT NULL CHECK (length(evidence_json) <= 4096),
    evaluated_at INTEGER NOT NULL, PRIMARY KEY (goal_id, attempt_no, check_index)
  ) STRICT;
`;

export const goalsMigrationId = '0001_goals';
export const goalsMigrationChecksum = 'e699499163b0787b4ea145e479a7f42838aa5bf6653376f35648d0a122da6f5d';

export function goalsChecksum() { return sourceChecksum({ text: goalsDdl }); }

/** Ledgered, new tables only. The older task tables stay in the unledgered baseline. */
export function migrateGoals({ kernel }: { kernel: Kernel }) {
  if (goalsChecksum() !== goalsMigrationChecksum) throw new Error('The goals migration changed after its checksum was pinned. Add a new step.');
  return migrate({ kernel, ledgerTable: 'difm_tasks_goals_migrations', steps: [
    { id: goalsMigrationId, checksum: goalsMigrationChecksum, up: async (target: Kernel) => { await executeDdl({ kernel: target, ddl: goalsDdl }); } },
  ] }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
