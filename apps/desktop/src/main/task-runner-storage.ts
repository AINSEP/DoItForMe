import type { DatabaseSync } from 'node:sqlite';
import { createTaskRunner, type RunnerStore, type TaskWorkspace } from '@difm/tasks';
import { createSqliteTaskRunnerStore, migrateTaskRunner } from '@difm/tasks/sqlite';
import { redactSecrets } from '../contracts/redaction.ts';
import { taskDigest } from './task-runner-workspace.ts';

export function initializeTaskExecution({ db, workspace, changed, now, newId }: {
  db: DatabaseSync; workspace: TaskWorkspace; changed: () => void; now: () => number; newId: () => string;
}) {
  migrateTaskRunner({ db });
  const store = createSqliteTaskRunnerStore({ db });
  const runner = createTaskRunner({ store, workspace, changed, now, newId, digest: taskDigest,
    redact: ({ text }) => redactSecrets({ input: text }) });
  runner.recover();
  return { runner, guard: bindMutationGuard({ latest: store.latest, db }) };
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
