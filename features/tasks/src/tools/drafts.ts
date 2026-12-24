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
  registry.register(command({ output: jsonOutput, id: 'task.editDraft', description: 'Edit an unapproved saved text draft on a task using optimistic concurrency.\nUse when: updating the text of a task draft artifact after reading its `id` and current content with task.get.\nDon\'t use when: approving a draft (use task.approveDraft) or editing general task fields (use task update commands).\nArguments: editTaskDraftInput containing the draft `id` from task.get, `expected` (exact current draft content), and the new content.\nReturns: `undefined` (void) on success.\nSide effects: overwrites the saved draft text in the task store; does not approve, send, or publish the draft.\nFails when: CommandRefusal(\'INPUT\') if the draft is unavailable, already approved (`state !== "draft"`), or `expected` does not match; CommandRefusal(\'BUSY\') during undo.\nKeywords: edit task draft, update draft text, revise saved draft. Example requests: "update the draft email on this task with the new date"; "fix a typo in my saved task draft".',
    input: editTaskDraftInput, risk: 'local-reversible', apply: (input, caller) => {
      draft(input, caller);
      tasks.editDraft(input);
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.approveDraft',
    approvalCopy: { title: 'Approve this draft?', summary: 'Marks the draft as approved. It is not sent or published.', actionVerb: 'Approve draft' },
    description: 'Mark an exact saved task draft artifact as approved (without sending or publishing it).\nUse when: the user wants to approve a specific unapproved draft identified by its draft ID from task.get.\nDon\'t use when: modifying the draft text first (use task.editDraft) or sending/publishing the artifact externally.\nArguments: `id` is the draft artifact UUID from task.get.\nReturns: `undefined` (void) on success.\nSide effects: transitions the draft state to approved (agentNeedsPerson: true — agent callers always require owner confirmation showing the exact draft content); does not send or publish anything externally.\nFails when: CommandRefusal(\'INPUT\') if the draft is unavailable or already approved; CommandApprovalError if declined/cancelled; CommandRefusal(\'CHANGED\') if the draft changed before apply; CommandRefusal(\'BUSY\') during undo.\nKeywords: approve task draft, sign off draft, confirm draft artifact. Example requests: "approve this task\'s saved draft"; "mark the draft reply on my task as approved".',
    input: taskIdInput, risk: 'local-reversible', agentNeedsPerson: true,
    approvalBinding: revisionBinding('1', 'task.approveDraft', taskIdInput, (input, caller) => JSON.stringify(draft(input, caller))),
    approval: (input, caller) => {
      const entry = draft(input, caller);
      return { title: 'Approve task draft', detail: redactSecrets({ input: [entry.taskTitle, entry.kind, entry.content, entry.fileRef].filter(Boolean).join('\n\n') }),
        confirmLabel: 'Approve draft' };
    },
    apply: (input, caller) => { draft(input, caller); tasks.approve(input); } }));
}
