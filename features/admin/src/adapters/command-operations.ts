import type { Operation } from '@difm/commands';
import type { DatabaseSync } from 'node:sqlite';

export type MeasureWork = <T>(operation: string, work: () => T) => T;
const statusReads = new Set(['keys.status', 'messaging.status', 'recording.status', 'skill.status']);
const auditRetentionMs = 90 * 24 * 60 * 60 * 1000;

function pruneCommandOperations(db: DatabaseSync) {
  // Only inserts by this version get a retention timestamp. Startup has no live undo history.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('command_operations') WHERE name = 'retained_from'").get()) {
    db.exec('ALTER TABLE command_operations ADD COLUMN retained_from INTEGER');
  }
  db.exec(`CREATE INDEX IF NOT EXISTS command_operations_retention ON command_operations(retained_from)
    WHERE retained_from IS NOT NULL AND approval_decision IS NULL`);
  db.prepare(`DELETE FROM command_operations WHERE retained_from < ? AND approval_decision IS NULL
    AND state IN ('applied', 'failed', 'undone') AND risk IN ('read', 'local-reversible')
    AND command NOT LIKE '%answer%' AND command NOT LIKE 'undo%'`).run(Date.now() - auditRetentionMs);
}

export function operationLog(db: DatabaseSync, measure: MeasureWork) {
  db.exec(`CREATE TABLE IF NOT EXISTS command_operations (
    id TEXT PRIMARY KEY, command TEXT NOT NULL, actor TEXT NOT NULL, scope TEXT NOT NULL,
    turn TEXT NOT NULL, risk TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL, approval_decision TEXT
  ) STRICT`);
  if (!db.prepare('PRAGMA table_info(command_operations)').all().some(({ name }) => name === 'approval_decision')) {
    db.exec('ALTER TABLE command_operations ADD COLUMN approval_decision TEXT');
  }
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
