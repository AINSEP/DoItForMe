import type { DatabaseSync } from 'node:sqlite';
import type { ApprovalsPort, ApprovalTarget } from '@difm/messaging';
import type { TaskService } from './tasks/service.ts';

function bindPendingApprovals({ db, now }: { db: DatabaseSync; now: () => number }) {
  const find = db.prepare(`SELECT task_id AS taskId FROM task_approvals
    WHERE id = ? AND action = 'continue-task' AND state = 'pending' AND expires_at = ? AND expires_at > ?`);
  return ({ id, expiresAt }: ApprovalTarget) => find.get(id, expiresAt, now()) as { taskId: string } | undefined;
}

export function bindMessagingApprovals({ db, tasks, now }: { db: DatabaseSync; tasks: TaskService; now: () => number }): ApprovalsPort {
  const pending = bindPendingApprovals({ db, now });
  return {
    pending: (target) => Boolean(pending(target)),
    decide: ({ decision, ...target }) => {
      const row = pending(target);
      if (!row) return false;
      try {
        tasks.runner.decide({ id: row.taskId, approvalId: target.id, decision, requireCurrent: true });
        return true;
      } catch {
        return false;
      }
    },
  };
}
