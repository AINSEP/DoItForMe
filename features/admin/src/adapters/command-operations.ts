import type { Operation } from '@difm/commands';
import type { DatabaseSync } from 'node:sqlite';

export type MeasureWork = <T>(operation: string, work: () => T) => T;
const statusReads = new Set(['keys.status', 'messaging.status', 'recording.status', 'skill.status']);
export const auditRetentionRows = 10_000;
const auditRetentionMs = 90 * 24 * 60 * 60 * 1000;

function pruneCommandOperations(db: DatabaseSync) {
  // Only inserts by this version get a retention timestamp. Startup has no live undo history.
  db.exec(`CREATE INDEX IF NOT EXISTS command_operations_retention ON command_operations(retained_from)
    WHERE retained_from IS NOT NULL AND approval_decision IS NULL`);
  const eligible = `retained_from IS NOT NULL AND approval_decision IS NULL
    AND state IN ('applied', 'failed', 'undone') AND risk IN ('read', 'local-reversible')
    AND command NOT LIKE '%answer%' AND command NOT LIKE 'undo%'`;
  db.prepare(`DELETE FROM command_operations WHERE ${eligible} AND id NOT IN (
    SELECT id FROM command_operations WHERE ${eligible} AND retained_from >= ?
    ORDER BY retained_from DESC, rowid DESC LIMIT ?)`).run(Date.now() - auditRetentionMs, auditRetentionRows);
}

export function operationLog(db: DatabaseSync, measure: MeasureWork) {
  pruneCommandOperations(db);
  const write = db.prepare(`INSERT INTO command_operations
    (id, command, actor, scope, turn, risk, at, state, approval_decision, retained_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET state = excluded.state, risk = excluded.risk, approval_decision = excluded.approval_decision`);
  // The write is synchronous on the main thread. Its own span puts a slow one in the stall record by command and phase.
  return ({ id, command: name, actor, scope, turn, risk, at, state, approvalDecision }: Operation) => {
    if (risk === 'read' && statusReads.has(name) && !approvalDecision) return;
    measure(`${name}.ledger_${state}`,
      () => { write.run(id, name, actor, scope, turn, risk, at, state, approvalDecision ?? null, Date.now()); });
  };
}
