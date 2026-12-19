import { revisionBinding, CommandRefusal } from '@difm/commands';
import { command, jsonOutput, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import { z } from 'zod';
import { taskIdInput, taskRecord, taskStatus, taskUpdateInput } from '@difm/contracts';
import type { TaskService } from '../adapters/tasks/service.ts';

export function registerTaskEdit({ registry, tasks }: { registry: DesktopRegistry; tasks: TaskService }) {
  registry.register(command({
    id: 'task.update', description: 'Update a task, including its status. Fields are merged. For a status listed in task.types humanStatuses, use task.confirmStatus for an owner-reviewed status-only change. Submitted must be recorded by the owner in the app.',
    input: taskUpdateInput, output: taskRecord, risk: 'local-reversible',
    apply: (input, { actor }) => tasks.update({ input, actor }),
    inverse: (input, { actor }) => {
      const previous = tasks.detail(input).task;
      return (expected) => () => tasks.restore({ previous, expected, actor });
    },
  }));
  const statusInput = taskIdInput.extend({ status: taskStatus.exclude(['submitted']) });
  const target = (input: z.output<typeof statusInput>, { actor }: { actor: 'agent' | 'user' }) => {
    const type = tasks.typeFor({ ...input, actor });
    const task = tasks.detail(input).task;
    if (!type.humanStatuses.includes(input.status)) throw new CommandRefusal('INPUT', 'Use task.update for a status that does not require owner review.');
    if (task.status === 'submitted' || type.humanStatuses.includes(task.status)) throw new CommandRefusal('INPUT', 'Only the owner can change an already confirmed task in the app.');
    return { task, before: type.statuses[task.status] ?? task.status, after: type.statuses[input.status] ?? input.status };
  };
  registry.register(command({
    id: 'task.confirmStatus', description: 'Ask the owner to confirm a status-only update to a task. Use task.types for status IDs and display names. This never performs an external action or records Submitted.',
    input: statusInput, output: taskRecord, risk: 'external',
    approvalBinding: revisionBinding('1', 'task.confirmStatus', statusInput, (input, caller) => JSON.stringify(target(input, caller))),
    approval: (input, caller) => {
      const { task, before, after } = target(input, caller);
      return { title: 'Confirm task status?', detail: task.title + '\n' + before + ' → ' + after, confirmLabel: 'Confirm' };
    },
    apply: (input, caller) => {
      target(input, caller);
      return tasks.update({ input, actor: caller.actor, reviewedStatus: true });
    },
  }));
}
