import type { DatabaseSync } from 'node:sqlite';
import { taskRunnerSchema } from './schema.js';
import type { Approval, Attempt, Receipt, RunnerStore, Step } from '../../core/types.js';

type SqlitePorts = { db: Pick<DatabaseSync, 'exec' | 'prepare'> };

export function migrateTaskRunner({ db }: SqlitePorts) {
  db.exec(taskRunnerSchema);
}

function bindAttempts({ db }: SqlitePorts): Pick<RunnerStore, 'latest' | 'running' | 'open' | 'link' | 'settle'> {
  const columns = 'id AS attemptId, task_id AS id, engine, run_id AS runId, revision, state, at';
  const latest = db.prepare(`SELECT ${columns} FROM task_attempts WHERE task_id = ? ORDER BY rowid DESC LIMIT 1`);
  const running = db.prepare(`SELECT ${columns} FROM task_attempts WHERE state = 'running'`);
  const open = db.prepare('INSERT INTO task_attempts (id, task_id, engine, run_id, revision, state, at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const link = db.prepare('UPDATE task_attempts SET run_id = ? WHERE task_id = ? AND id = ? AND run_id IS NULL');
  const settle = db.prepare("UPDATE task_attempts SET state = ? WHERE task_id = ? AND id = ? AND state IN ('running','waiting','rejected')");
  return {
    latest: ({ id }) => latest.get(id) as Attempt | undefined,
    running: () => running.all() as Attempt[],
    open: ({ id, attemptId, engine, runId, revision, state, at }) => { open.run(attemptId, id, engine, runId, revision, state, at); },
    link: ({ id, attemptId, runId }) => { link.run(runId, id, attemptId); },
    settle: ({ id, attemptId, state }) => { settle.run(state, id, attemptId); },
  };
}

function bindSteps({ db }: SqlitePorts): Pick<RunnerStore, 'steps' | 'putStep'> {
  const list = db.prepare('SELECT key, state, attempt, notes FROM task_steps WHERE task_id = ? ORDER BY rowid');
  const put = db.prepare(`INSERT INTO task_steps (task_id, key, state, attempt, notes) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(task_id, key) DO UPDATE SET state = excluded.state, attempt = excluded.attempt, notes = excluded.notes`);
  return {
    steps: ({ id }) => list.all(id) as Step[],
    putStep: ({ id, step }) => { put.run(id, step.key, step.state, step.attempt, step.notes); },
  };
}

function bindApprovals({ db }: SqlitePorts): Pick<RunnerStore, 'approval' | 'propose' | 'decide'> {
  const select = db.prepare(`SELECT id AS approvalId, step_key AS key, action, expires_at AS expiresAt, state, hold, hash
    FROM task_approvals WHERE task_id = ? AND state IN ('pending','approved')`);
  const insert = db.prepare(`INSERT INTO task_approvals (id, task_id, step_key, action, hash, expires_at, hold, state)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`);
  const decide = db.prepare("UPDATE task_approvals SET state = ? WHERE id = ? AND state IN ('pending','approved')");
  return {
    approval: ({ id }) => {
      const row = select.get(id) as (Omit<Approval, 'hold'> & { hold: number }) | undefined;
      return row && { ...row, hold: Boolean(row.hold) };
    },
    propose: ({ id, approval }) => {
      const { approvalId, key, action, hash, expiresAt, hold } = approval;
      insert.run(approvalId, id, key, action, hash, expiresAt, Number(hold));
    },
    decide: ({ approvalId, state }) => { decide.run(state, approvalId); },
  };
}

function bindReceipts({ db }: SqlitePorts): Pick<RunnerStore, 'hasActions' | 'receipt' | 'outcome' | 'unknown' | 'receipts'> {
  const insert = db.prepare('INSERT INTO task_action_receipts (id, attempt_id, action, target, at, outcome) VALUES (?, ?, ?, ?, ?, ?)');
  const update = db.prepare("UPDATE task_action_receipts SET outcome = ? WHERE id = ? AND outcome = 'started'");
  const unknown = db.prepare("UPDATE task_action_receipts SET outcome = 'unknown' WHERE outcome = 'started' AND attempt_id = coalesce(?, attempt_id)");
  const inFlight = db.prepare("SELECT 1 FROM task_action_receipts WHERE attempt_id = ? AND outcome = 'started' LIMIT 1");
  const select = db.prepare(`SELECT r.id AS receiptId, r.action, r.target, r.outcome, r.at
    FROM task_action_receipts r JOIN task_attempts a ON a.id = r.attempt_id
    WHERE a.task_id = ? ORDER BY r.rowid DESC LIMIT 100`);
  return {
    hasActions: ({ attemptId }) => Boolean(inFlight.get(attemptId)),
    receipt: ({ attemptId, receipt }) => {
      const { receiptId, action, target, at, outcome } = receipt;
      insert.run(receiptId, attemptId, action, target, at, outcome);
    },
    outcome: ({ receiptId, outcome }) => { update.run(outcome, receiptId); },
    unknown: ({ attemptId }) => { unknown.run(attemptId ?? null); },
    receipts: ({ id }) => select.all(id) as Receipt[],
  };
}

export function createSqliteTaskRunnerStore({ db }: SqlitePorts): RunnerStore {
  const transaction: RunnerStore['transaction'] = ({ work }) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = work();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  return { transaction, ...bindAttempts({ db }), ...bindSteps({ db }), ...bindApprovals({ db }), ...bindReceipts({ db }) };
}
