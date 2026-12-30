import type { TaskStatus } from '@difm/contracts';
import { taskReadiness } from '../../core/readiness.ts';
import { taskDependencyCopy } from '../../core/tasks-i18n.ts';
import type { createTaskDependencies } from './dependencies.ts';
import type { createTaskActivity } from './activity.ts';

export type TaskStatusChanged = (input: { id: string; before: TaskStatus; after: TaskStatus | undefined; actor: 'user' | 'agent' }) => void;

export function bindDependencyActivity({ dependencies, log }: {
  dependencies: ReturnType<typeof createTaskDependencies>; log: ReturnType<typeof createTaskActivity>['log'];
}): TaskStatusChanged {
  return ({ id, before, after, actor }) => {
    if (before === 'done' || after !== 'done') return;
    for (const dependent of dependencies.dependents({ id })) {
      if (taskReadiness({ waitsFor: dependencies.list(dependent) }).ready) {
        log({ id: dependent.id, actor, message: taskDependencyCopy.becameReady });
      }
    }
  };
}
