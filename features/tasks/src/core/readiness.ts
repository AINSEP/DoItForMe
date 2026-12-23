import type { Task } from '@difm/contracts';

export function taskReadiness({ waitsFor = [] }: Pick<Task, 'waitsFor'>) {
  const unfinished = waitsFor.filter(({ status }) => status !== 'done');
  return { ready: unfinished.length === 0, unfinished };
}

export function taskRunWaitMessage(task: Pick<Task, 'waitsFor'>, actor: 'agent' | 'user') {
  if (actor === 'user') return;
  const { ready, unfinished } = taskReadiness(task);
  if (!ready) return 'This task is waiting for unfinished tasks: ' + unfinished.map(({ id }) => id).join(', ') + '.';
}
