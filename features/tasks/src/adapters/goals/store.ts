import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';
import type { GoalCheck, GoalState, GoalStopReason, GoalSubject } from '@difm/contracts';

type Db = Pick<DatabaseSync, 'exec' | 'prepare'> & { isTransaction?: boolean };
export const liveStates: readonly GoalState[] = ['active', 'checking', 'continuing', 'blocked'];

export type GoalRow = {
  id: string; scope: string; subject: GoalSubject; objective: string; checks: GoalCheck[]; maxAttempts: number; attemptsUsed: number;
  deadline?: number; state: GoalState; stopReason?: GoalStopReason; revision: number; createdBy: 'user' | 'agent'; createdAt: number; updatedAt: number;
};
export type AttemptRow = { goalId: string; attemptNo: number; kind: 'initial' | 'continuation'; reservedAt: number; claimedAt?: number;
  claimedBy?: string; taskAttemptId?: string; finishedAt?: number; outcome?: string };
export type CheckRow = { goalId: string; attemptNo: number; index: number; passed: boolean | null; summary: string; evidence: string; at: number };

type Raw = Record<string, unknown>;
const opt = <T,>(value: unknown): T | undefined => value === null || value === undefined ? undefined : value as T;
const subjectOf = (kind: string, id: string): GoalSubject => kind === 'task' ? { kind: 'task', taskId: id } : { kind: 'chat', conversationId: id };
export const subjectKey = (subject: GoalSubject) => subject.kind === 'task' ? subject.taskId : subject.conversationId;

function goalFrom(row: Raw): GoalRow {
  return { id: row['id'] as string, scope: row['scope_id'] as string, subject: subjectOf(row['subject_kind'] as string, row['subject_id'] as string),
    objective: row['objective'] as string, checks: JSON.parse(row['checks_json'] as string) as GoalCheck[], maxAttempts: row['max_attempts'] as number,
    attemptsUsed: row['attempts_used'] as number, deadline: opt(row['deadline_at']), state: row['state'] as GoalState, stopReason: opt(row['stop_reason']),
    revision: row['revision'] as number, createdBy: row['created_by'] as 'user' | 'agent', createdAt: row['created_at'] as number, updatedAt: row['updated_at'] as number };
}

function attemptFrom(row: Raw): AttemptRow {
  return { goalId: row['goal_id'] as string, attemptNo: row['attempt_no'] as number, kind: row['kind'] as AttemptRow['kind'], reservedAt: row['reserved_at'] as number,
    claimedAt: opt(row['claimed_at']), claimedBy: opt(row['claimed_by']), taskAttemptId: opt(row['task_attempt_id']), finishedAt: opt(row['finished_at']), outcome: opt(row['outcome']) };
}

export type GoalPatch = { state: GoalState; stopReason?: GoalStopReason | null; attemptsUsed?: number; maxAttempts?: number };

function goalReads(db: Db) {
  const q = (sql: string) => db.prepare(sql);
  const byId = q('SELECT * FROM task_goals WHERE id = ?');
  const liveFor = q(`SELECT * FROM task_goals WHERE subject_kind = ? AND subject_id = ? AND state IN ('active','checking','continuing','blocked') ORDER BY created_at DESC LIMIT 1`);
  const latestFor = q('SELECT * FROM task_goals WHERE subject_kind = ? AND subject_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1');
  const attempts = q('SELECT * FROM task_goal_attempts WHERE goal_id = ? ORDER BY attempt_no');
  const checks = q('SELECT * FROM task_goal_checks WHERE goal_id = ? ORDER BY attempt_no DESC, check_index');
  const list = q('SELECT * FROM task_goals ORDER BY updated_at DESC, rowid DESC');
  const byState = (states: string[]) => q(`SELECT * FROM task_goals WHERE state IN (${states.map(() => '?').join(',')})`).all(...states) as Raw[];
  return {
    get: (id: string) => { const row = byId.get(id) as Raw | undefined; return row && goalFrom(row); },
    live: (subject: GoalSubject) => { const row = liveFor.get(subject.kind, subjectKey(subject)) as Raw | undefined; return row && goalFrom(row); },
    latest: (subject: GoalSubject) => { const row = latestFor.get(subject.kind, subjectKey(subject)) as Raw | undefined; return row && goalFrom(row); },
    all: () => (list.all() as Raw[]).map(goalFrom),
    inStates: (states: GoalState[]) => byState(states).map(goalFrom),
    attempts: (goalId: string) => (attempts.all(goalId) as Raw[]).map(attemptFrom),
    checks: (goalId: string): CheckRow[] => (checks.all(goalId) as Raw[]).map((row) => ({ goalId, attemptNo: row['attempt_no'] as number, index: row['check_index'] as number,
      passed: row['passed'] === null ? null : Boolean(row['passed']), summary: row['summary'] as string, evidence: row['evidence_json'] as string, at: row['evaluated_at'] as number })),
  };
}

function goalWrites({ db, now }: { db: Db; now: () => number }) {
  const q = (sql: string) => db.prepare(sql);
  const insertGoal = q(`INSERT INTO task_goals (id, scope_id, subject_kind, subject_id, objective, checks_json, max_attempts, attempts_used, deadline_at, state, stop_reason, revision, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 'active', NULL, 1, ?, ?, ?)`);
  const insertAttempt = q('INSERT INTO task_goal_attempts (goal_id, attempt_no, kind, reserved_at, task_attempt_id) VALUES (?, ?, ?, ?, ?)');
  const patch = q(`UPDATE task_goals SET state = ?, stop_reason = ?, attempts_used = ?, max_attempts = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?`);
  const putCheck = q(`INSERT INTO task_goal_checks (goal_id, attempt_no, check_index, passed, summary, evidence_json, evaluated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(goal_id, attempt_no, check_index) DO UPDATE SET passed = excluded.passed, summary = excluded.summary, evidence_json = excluded.evidence_json, evaluated_at = excluded.evaluated_at`);
  const finish = q('UPDATE task_goal_attempts SET finished_at = coalesce(finished_at, ?), outcome = coalesce(outcome, ?) WHERE goal_id = ? AND attempt_no = ?');
  const claim = q('UPDATE task_goal_attempts SET claimed_at = ?, claimed_by = ? WHERE goal_id = ? AND attempt_no = ? AND claimed_at IS NULL');
  const link = q('UPDATE task_goal_attempts SET task_attempt_id = ? WHERE goal_id = ? AND attempt_no = ? AND task_attempt_id IS NULL');
  const run = <T,>(work: () => T): T => {
    if (db.isTransaction) return work();
    let result!: T;
    transaction(db as DatabaseSync, () => { result = work(); });
    return result;
  };
  return {
    transaction: run,
    insert: ({ id, scope, subject, objective, checks: list, maxAttempts, deadline, createdBy, taskAttemptId }: {
      id: string; scope: string; subject: GoalSubject; objective: string; checks: GoalCheck[]; maxAttempts: number; deadline?: number;
      createdBy: 'user' | 'agent'; taskAttemptId?: string;
    }) => run(() => {
      const at = now();
      insertGoal.run(id, scope, subject.kind, subjectKey(subject), objective, JSON.stringify(list), maxAttempts, deadline ?? null, createdBy, at, at);
      insertAttempt.run(id, 1, 'initial', at, taskAttemptId ?? null);
    }),
    /** Compare-and-set on revision. Returns false when another caller already moved the goal. */
    update: (goal: GoalRow, change: GoalPatch) => {
      const result = patch.run(change.state, change.stopReason === undefined ? null : change.stopReason, change.attemptsUsed ?? goal.attemptsUsed,
        change.maxAttempts ?? goal.maxAttempts, now(), goal.id, goal.revision);
      return Number(result.changes) === 1;
    },
    reserve: (goalId: string, attemptNo: number) => { insertAttempt.run(goalId, attemptNo, 'continuation', now(), null); },
    claim: (goalId: string, attemptNo: number, claimer: string) => Number(claim.run(now(), claimer, goalId, attemptNo).changes) === 1,
    linkTaskAttempt: (goalId: string, attemptNo: number, taskAttemptId: string) => Number(link.run(taskAttemptId, goalId, attemptNo).changes) === 1,
    finishAttempt: (goalId: string, attemptNo: number, outcome: string) => { finish.run(now(), outcome, goalId, attemptNo); },
    putCheck: ({ goalId, attemptNo, index, passed, summary, evidence, at }: CheckRow) => {
      putCheck.run(goalId, attemptNo, index, passed === null ? null : Number(passed), summary.slice(0, 200), evidence.slice(0, 4096), at);
    },
  };
}

export const createGoalStore = (ports: { db: Db; now: () => number }) => ({ ...goalReads(ports.db), ...goalWrites(ports) });
export type GoalStore = ReturnType<typeof createGoalStore>;
