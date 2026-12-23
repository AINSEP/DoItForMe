import type { Task } from '@difm/contracts';

export function taskReadiness({ waitsFor = [] }: Pick<Task, 'waitsFor'>) {
  const unfinished = waitsFor.filter(({ status }) => status !== 'done');
  return { ready: unfinished.length === 0, unfinished };
}
