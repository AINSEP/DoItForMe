import { bindTaskRunStop, scopeDesktopTools, taskTurnPlan } from '@difm/tasks/tools';
import type { TaskInvocationScope } from '@difm/contracts';
import type { TaskRunPorts } from '../../task-run-ports.ts';

export function taskInvocationScope(scope: TaskInvocationScope | null): TaskInvocationScope | null {
  if (!scope) return null;
  const { task, ocrVision, phone } = scope;
  return { task, ocrVision, phone: phone && { check: () => phone.check() } };
}

export function bindTaskRuns(): TaskRunPorts {
  return {
    plan: taskTurnPlan,
    bindStop: ({ lifecycle, report }) => bindTaskRunStop({ cancel: (input) => lifecycle()?.cancel(input), report }),
    scopeTools: ({ tools, scopeOf }) => scopeDesktopTools({ tools, scopeOf: (input) => taskInvocationScope(scopeOf(input)) }),
  };
}
