import type { DatabaseSync } from 'node:sqlite';
import { createTaskRunner, type RunnerStore, type TaskWorkspace } from '../core/index.ts';
import { createSqliteTaskRunnerStore, migrateTaskRunner } from './execution/sqlite.ts';
import { redactSecrets } from '@difm/contracts';
import { taskDigest } from './task-runner-workspace.ts';

export function initializeTaskExecution({ db, workspace, changed, now, newId }: {
  db: DatabaseSync; workspace: TaskWorkspace; changed: () => void; now: () => number; newId: () => string;
}) {
  migrateTaskRunner({ db });
  const store = createSqliteTaskRunnerStore({ db });
  const runner = createTaskRunner({ store, workspace, changed, now, newId, digest: taskDigest,
    redact: ({ text }) => redactSecrets({ input: text }) });
  repairLegacyInterruptions({ db, workspace, transaction: store.transaction });
  runner.recover();
  return { runner, guard: bindMutationGuard({ latest: store.latest, db }) };
}

function repairLegacyInterruptions({ db, workspace, transaction }: {
  db: DatabaseSync; workspace: TaskWorkspace; transaction: RunnerStore['transaction'];
}) {
  const legacy = db.prepare(`SELECT tasks.id FROM tasks WHERE status = 'in-progress' AND (
    SELECT state FROM task_attempts WHERE task_id = tasks.id ORDER BY rowid DESC LIMIT 1
  ) = 'interrupted' AND EXISTS (
    SELECT 1 FROM task_steps step JOIN task_events event ON event.task_id = step.task_id AND event.message = step.notes
    WHERE step.task_id = tasks.id AND step.state = 'failed' AND event.actor = 'agent' AND event.at >= tasks.updated_at
      AND event.rowid > coalesce((SELECT max(rowid) FROM task_events
        WHERE task_id = tasks.id AND (message GLOB 'Status changed from *' OR message = 'Task change undone.')), 0)
  )`);
  // Match the old settlement activity to the failed step and preserve subsequent manual status changes.
  transaction({ work: () => {
    for (const { id } of legacy.all() as { id: string }[]) workspace.status({ id, state: 'interrupted', reason: null });
  } });
}

function bindMutationGuard({ latest, db }: Pick<RunnerStore, 'latest'> & { db: DatabaseSync }) {
  const parent = db.prepare('SELECT task_id AS id FROM task_artifacts WHERE id = ?');
  return {
    write: ({ id, actor, step = false, status }: { id: string; actor: 'agent' | 'user'; step?: boolean; status?: string | undefined }) => {
      const state = latest({ id })?.state;
      if (!state) return;
      if (actor === 'agent') throw new Error('Use the task runner to update this task.');
      if (state === 'running') throw new Error('This task is running.');
      if (state === 'waiting' && (step || (status && status !== 'waiting-on-you'))) {
        throw new Error('Resolve the pending task review first.');
      }
    },
    draft: ({ id }: { id: string }) => {
      const task = parent.get(id) as { id: string } | undefined;
      const state = task && latest(task)?.state;
      if (state && state !== 'ready' && state !== 'done' && state !== 'skipped') throw new Error('Review this draft through task execution.');
    },
  };
}

export type TaskRunner = ReturnType<typeof initializeTaskExecution>['runner'];
