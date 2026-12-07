import { editTaskDraftInput } from '../../../contracts/notes.ts';
import { redactSecrets } from '../../../contracts/redaction.ts';
import { taskIdInput } from '../../../contracts/tasks.ts';
import { jsonOutput, command } from '../../../main/commands/actions.ts';
import type { DesktopRegistry, CommandCaller } from '../../../main/commands/service.ts';
import type { TaskService } from '../../../main/tasks/service.ts';

export function registerTaskDraftCommands({ registry, tasks }: { registry: DesktopRegistry; tasks: TaskService }) {
  const draft = ({ id }: { id: string }, { actor }: CommandCaller) => {
    const entry = tasks.readDraft({ id, actor });
    if (entry.state !== 'draft') throw new Error('This draft is unavailable or already approved.');
    return entry;
  };
  registry.register(command({ output: jsonOutput, id: 'task.editDraft', description: 'Edit an exact saved text draft. Read task.get for the artifact ID and its current content, then use that content as expected.',
    input: editTaskDraftInput, risk: 'local-reversible', apply: (input, caller) => {
      draft(input, caller);
      tasks.editDraft(input);
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.approveDraft', description: 'Approve the exact saved artifact identified by its draft ID from task.get. Requires user confirmation when called from chat.',
    input: taskIdInput, risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
    revision: (input, caller) => JSON.stringify(draft(input, caller)),
    approval: (input, caller) => {
      const entry = draft(input, caller);
      return { title: 'Approve task draft', detail: redactSecrets({ input: [entry.taskTitle, entry.kind, entry.content, entry.fileRef].filter(Boolean).join('\n\n') }),
        confirmLabel: 'Approve draft' };
    },
    apply: (input, caller) => { draft(input, caller); tasks.approve(input); } }));
}
