import type { DatabaseSync } from 'node:sqlite';
import type { ApprovalSubject, ScheduleLimit } from '@difm/contracts';
import type { JobContext } from '@difm/scheduler';
import { transaction } from '@difm/storage/transaction';
import type { SqliteDb } from '@jini-ai/core/contracts/storage';
import { createRoutineSpendGate } from '@jini-ai/daemon';
import { createSqliteRoutineStore } from '@jini-ai/daemon/routines/sqlite';

// The routine store prepares on the app connection. Its ledger reserves under an immediate lock.
function scheduleLedger(db: DatabaseSync) {
  const connection = {
    prepare: (sql: string) => db.prepare(sql),
    transaction: (work: (...args: unknown[]) => unknown) => {
      const run = (...args: unknown[]) => transaction(db, () => work(...args));
      return Object.assign(run, { immediate: run });
    },
  };
  return createSqliteRoutineStore({ db: connection as unknown as SqliteDb, scope: 'desktop-schedules' }).persistence.spendLedger;
}

export function bindScheduleSpending(db: DatabaseSync, now: () => number) {
  const read = db.prepare('SELECT currency, cap_micros AS capMicros FROM scheduler_limits WHERE schedule_id = ?');
  const save = db.prepare('INSERT OR REPLACE INTO scheduler_limits VALUES (?, ?, ?)');
  const clear = db.prepare('DELETE FROM scheduler_limits WHERE schedule_id = ?');
  const limit = (id: string) => read.get(id) as ScheduleLimit | undefined;
  let ledger: ReturnType<typeof scheduleLedger>;
  function forRun(context: JobContext) {
    const { scheduleId, runId, signal, record } = context;
    const opened = limit(scheduleId);
    if (!opened || context.trigger === 'manual') return;
    const gate = createRoutineSpendGate({
      routine: { id: scheduleId, schedule: { timezone: 'UTC' }, spend: { ...opened, autoPay: true, per: 'run' } },
      runId, signal, now, ledger: ledger ??= scheduleLedger(db), entry: ({ text }) => record({ text }), onLimit: () => {},
    });
    return async ({ quote, title, toolId }: ApprovalSubject) => {
      if (!quote || quote.currency !== opened.currency || JSON.stringify(limit(scheduleId)) !== JSON.stringify(opened)) return false;
      const result = await gate.request({ quote, summary: title, toolId });
      // Keep the full maximum reserved when the provider does not report a final amount.
      return result.decision === 'auto-approved';
    };
  }
  return { limit, forRun, set: (id: string, value: ScheduleLimit | null) => {
    if (value) save.run(id, value.currency, value.capMicros);
    else clear.run(id);
  } };
}
