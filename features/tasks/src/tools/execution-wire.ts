import { taskExecutionInput } from '@difm/contracts';

export function bindTaskExecution(invoke: (id: 'task.run' | 'taskRun.refresh' | 'taskRun.review', input: unknown) => Promise<unknown>) {
  return async (input: unknown) => {
    const { action, ...target } = taskExecutionInput.parse(input);
    if (action === 'run') return invoke('task.run', target);
    if (action === 'refresh') return invoke('taskRun.refresh', target);
    return invoke('taskRun.review', { ...target, decision: action });
  };
}
