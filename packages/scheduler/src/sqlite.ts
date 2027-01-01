import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';
import type { Run, Schedule, ScheduleInput, SchedulerStore } from './types.js';
export { migrateScheduler } from './migration.js';

type ScheduleRow = Pick<Schedule, 'id' | 'nextRunAt' | 'lastRunAt' | 'lastStatus' | 'lastSummary'> & { input: string };
type HistoryRow = Omit<Run, 'usage' | 'entries'> & { cursor: number; scheduleName: string; tokens: number; costMicros: number };
const schedules = `SELECT s.id, s.input, s.next_at AS nextRunAt, r.started_at AS lastRunAt, r.status AS lastStatus, r.summary AS lastSummary
  FROM scheduler_schedules s LEFT JOIN scheduler_runs r ON r.sequence = (
    SELECT sequence FROM scheduler_runs WHERE schedule_id = s.id ORDER BY sequence DESC LIMIT 1
  ) WHERE s.deleted = 0`;
const runs = `SELECT sequence AS cursor, id, schedule_id AS scheduleId, schedule_name AS scheduleName, trigger, slot_at AS slotAt,
  started_at AS startedAt, finished_at AS finishedAt, status, summary, tokens, cost_micros AS costMicros FROM scheduler_runs`;

function decode({ row }: { row: ScheduleRow }): Schedule {
  const { input, ...state } = row;
  return { ...JSON.parse(input) as ScheduleInput, ...state };
}

function bindSchedules({ db }: { db: DatabaseSync }): Pick<SchedulerStore, 'get' | 'list' | 'put' | 'remove' | 'due' | 'atomic'> {
  const get = db.prepare(`${schedules} AND s.id = ?`);
  const list = db.prepare(`${schedules} ORDER BY s.rowid DESC`);
  const due = db.prepare(`${schedules} AND s.next_at <= ? AND s.id NOT IN (SELECT value FROM json_each(?))
    ORDER BY s.next_at, s.id LIMIT ?`);
  const put = db.prepare(`INSERT INTO scheduler_schedules (id, input, next_at) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET input = excluded.input, next_at = excluded.next_at`);
  const remove = db.prepare('UPDATE scheduler_schedules SET deleted = 1, next_at = NULL WHERE id = ?');
  return {
    get: ({ id }) => {
      const row = get.get(id) as ScheduleRow | undefined;
      return row && decode({ row });
    },
    list: () => (list.all() as ScheduleRow[]).map((row) => decode({ row })),
    due: ({ now, limit, busy }) => (due.all(now, JSON.stringify(busy), limit) as ScheduleRow[]).map((row) => decode({ row })),
    put: ({ schedule }) => {
      const { id, nextRunAt, lastRunAt: _lastRunAt, lastStatus: _lastStatus, lastSummary: _lastSummary, ...input } = schedule;
      put.run(id, JSON.stringify(input), nextRunAt);
    },
    remove: ({ id }) => { remove.run(id); },
    atomic: ({ work }) => transaction(db, work),
  };
}

function bindHistory({ db }: { db: DatabaseSync }): SchedulerStore['history'] {
  const all = db.prepare(`${runs} WHERE sequence < ? ORDER BY sequence DESC LIMIT ?`);
  const bySchedule = db.prepare(`${runs} WHERE schedule_id = ? AND sequence < ? ORDER BY sequence DESC LIMIT ?`);
  const entries = db.prepare('SELECT text FROM scheduler_run_entries WHERE run_id = ? ORDER BY rowid');
  return ({ id, before = Number.MAX_SAFE_INTEGER, limit }) => {
    const rows = (id ? bySchedule.all(id, before, limit) : all.all(before, limit)) as HistoryRow[];
    return rows.map(({ tokens, costMicros, ...run }) => ({
      ...run, usage: { tokens, costMicros }, entries: (entries.all(run.id) as { text: string }[]).map(({ text }) => text),
    }));
  };
}

export function createSqliteSchedulerStore({ db }: { db: DatabaseSync }): SchedulerStore {
  const claimSlot = db.prepare(`INSERT INTO scheduler_slot_claims (schedule_id, slot_at) VALUES (?, ?)
    ON CONFLICT(schedule_id, slot_at) DO NOTHING`);
  const begin = db.prepare(`INSERT INTO scheduler_runs (id, schedule_id, schedule_name, trigger, slot_at, started_at,
    finished_at, status, summary, tokens, cost_micros) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`);
  const running = db.prepare("SELECT 1 FROM scheduler_runs WHERE schedule_id = ? AND status = 'running'");
  const append = db.prepare(`INSERT INTO scheduler_run_entries (run_id, text)
    SELECT id, ? FROM scheduler_runs WHERE id = ? AND status = 'running'`);
  const finish = db.prepare(`UPDATE scheduler_runs SET finished_at = ?, status = ?, summary = ?, tokens = ?, cost_micros = ?
    WHERE id = ? AND status = 'running'`);
  const recover = db.prepare(`UPDATE scheduler_runs SET finished_at = ?, status = 'interrupted',
    summary = 'The app closed before this run finished.' WHERE status = 'running'`);
  return {
    ...bindSchedules({ db }), history: bindHistory({ db }),
    claimSlot: ({ scheduleId, slotAt }) => Number(claimSlot.run(scheduleId, slotAt).changes) === 1,
    begin: ({ run, scheduleName }) => {
      begin.run(run.id, run.scheduleId, scheduleName, run.trigger, run.slotAt, run.startedAt, run.finishedAt, run.status, run.summary);
    },
    running: ({ id }) => Boolean(running.get(id)),
    append: ({ id, text }) => { append.run(text, id); },
    finish: ({ run }) => { finish.run(run.finishedAt, run.status, run.summary, run.usage.tokens, run.usage.costMicros, run.id); },
    recover: ({ now }) => { recover.run(now); },
  };
}

/** Join a page of job signals to the corresponding scheduler history without copying failure text into telemetry. */
export function scheduleReasons(db: DatabaseSync, ids: readonly string[]) {
  const rows = db.prepare(`SELECT id, summary FROM scheduler_runs
    WHERE id IN (SELECT value FROM json_each(?)) AND status IN ('failed', 'limited')`).all(JSON.stringify(ids));
  return new Map(rows.map(row => [String(row['id']), String(row['summary'])]));
}
