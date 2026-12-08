import type { ChatFailureReporter } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import type { ApprovalsPort, ApprovalTarget } from '@difm/messaging-notify';
import type { TaskService } from './tasks-persistence.ts';

function bindPendingApprovals({ db, now }: { db: DatabaseSync; now: () => number }) {
  const find = db.prepare(`SELECT task_id AS taskId FROM task_approvals
    WHERE id = ? AND action = 'continue-task' AND state = 'pending' AND expires_at = ? AND expires_at > ?`);
  return ({ id, expiresAt }: ApprovalTarget) => find.get(id, expiresAt, now()) as { taskId: string } | undefined;
}

export function bindMessagingApprovals({ db, decide, now, report }: { db: DatabaseSync; decide: TaskService['runner']['decide']; now: () => number; report?: ChatFailureReporter }): ApprovalsPort {
  const pending = bindPendingApprovals({ db, now });
  return {
    pending: (target) => Boolean(pending(target)),
    decide: ({ decision, ...target }) => {
      const row = pending(target);
      if (!row) return false;
      try {
        decide({ id: row.taskId, approvalId: target.id, decision, requireCurrent: true });
        return true;
      } catch (error) {
        report?.({ operation: 'messaging.taskApproval', error });
        return false;
      }
    },
  };
}
