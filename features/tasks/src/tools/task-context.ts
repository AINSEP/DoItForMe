import { chatRun, command, jsonOutput } from './shared.ts';
import { z } from 'zod';
import { draftInput, eventInput, referenceScope, siteInput } from '@difm/contracts';
import type { TaskService } from '../adapters/tasks/service.ts';

function taskTool<S extends z.ZodType>({ id, description, input, risk, apply }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible'; apply: (input: z.output<S>) => unknown;
}) {
  return command({ id, description, input, inputSchema: z.toJSONSchema(input), risk, output: jsonOutput,
    apply: (data, caller) => {
      chatRun(caller);
      return apply(data);
    },
  });
}

export function buildTaskTools({ tasks }: { tasks: TaskService }) {
  return [
    taskTool({ id: 'task.saveDraft', description: 'Save an artifact draft on a task for owner review.\nUse when: Storing a prepared text draft (and optional file reference) on a task during a chat turn; also display the draft in chat for the user.\nDon\'t use when: Saving a draft inside an active task runner step — use taskRun.draft instead; editing an existing saved draft — use task.editDraft instead; approving a draft — use task.approveDraft instead.\nArguments: Required id (task UUID from task.list or task.get), kind (artifact label, 1-120 chars), and content (draft text, 1-16000 chars), plus optional fileRef (1-16000 chars).\nReturns: Saved draft artifact record from TaskService.\nSide effects: Appends a new draft artifact with state "draft" to the task. Does not mark it approved or send/publish it.\nFails when: Throws CommandRefusal with code INPUT if the task is missing or arguments fail validation; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: save task draft, attach draft text, draft artifact. Examples: "Save this cover letter draft onto the job application task"; "Store my reply draft for review on that task".',
      input: draftInput, risk: 'local-reversible', apply: (input) => tasks.draft({ input }) }),
    taskTool({ id: 'task.log', description: 'Record an activity event and optional evidence on a task.\nUse when: Appending a progress note, audit entry, or source evidence to a task\'s event history during a chat turn.\nDon\'t use when: Updating task fields or status — use task.update instead; changing a step\'s state — use task.setStep instead; completing a task runner step — use taskRun.complete instead.\nArguments: Required id (task UUID from task.list or task.get) and message (1-16000 chars), plus optional evidence (1-16000 chars).\nReturns: Recorded TaskEvent object from TaskService.\nSide effects: Appends one event entry to the task\'s activity log. Does not change task status, steps, or drafts.\nFails when: Throws CommandRefusal with code INPUT if the task does not exist or arguments are invalid; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: log task note, record activity, add task evidence. Examples: "Log that I called the vendor on this task"; "Record the confirmation details in the task history".',
      input: eventInput, risk: 'local-reversible', apply: (input) => tasks.log({ input }) }),
    taskTool({ id: 'task.answers', description: 'Read scoped and global saved answers plus user-authored facts for an enabled task type.\nUse when: Retrieving reusable answers and verified user facts with provenance for a specific task type during a chat turn.\nDon\'t use when: Filtering all reference categories by query or kind — use task.references instead; reading domain-specific site notes — use task.siteNotes instead; reading references inside an active task run — use taskRun.references instead.\nArguments: Required typeId (enabled task type ID from task.types).\nReturns: Object with answers (array of { key, answer, typeId }) and facts (array of { key, value, source }).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if typeId is missing, disabled, or invalid; UNAVAILABLE if disabled.\nKeywords: saved answers, user facts, reusable task answers. Examples: "Look up my saved answers for job applications"; "Check my profile facts for this task type".',
      input: referenceScope, risk: 'read', apply: (input) => {
        tasks.types.requireEnabled({ id: input.typeId });
        return { answers: tasks.references.answers(input), facts: tasks.references.facts() };
      } }),
    taskTool({ id: 'task.siteNotes', description: 'Read saved notes for a website domain in the context of an enabled task type.\nUse when: Checking saved tips, quirks, or instructions for a specific domain before working on a task for that site.\nDon\'t use when: Listing all site notes, answers, or facts with search filters — use task.references instead; saving new domain notes — use task.saveReference instead.\nArguments: Required typeId (enabled task type ID from task.types) and domain (lowercase hostname like "example.com", max 253 chars).\nReturns: Saved site note record for the domain (or null/undefined if none is saved).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if typeId is disabled/unknown or domain is invalid; UNAVAILABLE if disabled.\nKeywords: site notes, website instructions, domain tips. Examples: "Do I have any saved notes for example.com?"; "Check my site notes for that portal before filling it out".',
      input: siteInput, risk: 'read', apply: ({ typeId, domain }) => {
        tasks.types.requireEnabled({ id: typeId });
        return tasks.references.site({ domain });
      } }),
  ];
}
