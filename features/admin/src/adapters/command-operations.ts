import type { Operation } from '@difm/commands';
import type { DatabaseSync } from 'node:sqlite';

export type MeasureWork = <T>(operation: string, work: () => T) => T;
const statusReads = new Set([
  'agent.geminiToolsStatus', 'browser.ainsep_status', 'browser.control_status', 'keys.status',
  'messaging.receipt', 'messaging.status', 'recording.status', 'secrets.cardStatus', 'skill.status',
]);

export function operationLog(db: DatabaseSync, measure: MeasureWork) {
  const write = db.prepare(`INSERT INTO command_operations
    (id, command, actor, scope, turn, risk, at, state, approval_decision) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET state = excluded.state, risk = excluded.risk, approval_decision = excluded.approval_decision`);
  // The write is synchronous on the main thread. Its own span puts a slow one in the stall record by command and phase.
  return ({ id, command: name, actor, scope, turn, risk, at, state, approvalDecision }: Operation) => {
    if (risk === 'read' && statusReads.has(name) && !approvalDecision) return;
    measure(`${name}.ledger_${state}`,
      () => { write.run(id, name, actor, scope, turn, risk, at, state, approvalDecision ?? null); });
  };
}
