import type { Task } from '@difm/contracts';
import { taskDependencyCopy } from './tasks-i18n.ts';

export function taskReadiness({ waitsFor = [] }: Pick<Task, 'waitsFor'>) {
  const unfinished = waitsFor.filter(({ status }) => status !== 'done');
  return { ready: unfinished.length === 0, unfinished };
}

export function taskRunWaitMessage(task: Pick<Task, 'waitsFor'>, actor: 'agent' | 'user') {
  if (actor === 'user') return;
  // No task IDs here: the tool server masks long IDs in error text.
  if (!taskReadiness(task).ready) return taskDependencyCopy.blockedRun;
}
