import { revisionBinding, CommandRefusal } from '@difm/commands';
import { command, jsonOutput, type TaskCommandCaller as CommandCaller, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import { editTaskDraftInput } from '@difm/contracts';
import { redactSecrets } from '@difm/contracts';
import { taskIdInput } from '@difm/contracts';
import type { TaskService } from '../adapters/tasks/service.ts';

export function registerTaskDraftCommands({ registry, tasks }: { registry: DesktopRegistry; tasks: Pick<TaskService, 'readDraft' | 'editDraft' | 'approve'> }) {
  const draft = ({ id }: { id: string }, { actor }: CommandCaller) => {
    const entry = tasks.readDraft({ id, actor });
    if (entry.state !== 'draft') throw new CommandRefusal('INPUT', 'This draft is unavailable or already approved.');
    return entry;
  };
  registry.register(command({ output: jsonOutput, id: 'task.editDraft', description: 'Edit an exact saved text draft. Read task.get for the artifact ID and its current content, then use that content as expected.',
    input: editTaskDraftInput, risk: 'local-reversible', apply: (input, caller) => {
      draft(input, caller);
      tasks.editDraft(input);
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.approveDraft',
    description: 'Mark the exact saved artifact identified by its draft ID from task.get as approved. This does not send or publish it. Agents need confirmation from a person.',
    input: taskIdInput, risk: 'local-reversible', agentNeedsPerson: true,
    approvalBinding: revisionBinding('1', 'task.approveDraft', taskIdInput, (input, caller) => JSON.stringify(draft(input, caller))),
    approval: (input, caller) => {
      const entry = draft(input, caller);
      return { title: 'Approve task draft', detail: redactSecrets({ input: [entry.taskTitle, entry.kind, entry.content, entry.fileRef].filter(Boolean).join('\n\n') }),
        confirmLabel: 'Approve draft' };
    },
    apply: (input, caller) => { draft(input, caller); tasks.approve(input); } }));
}
