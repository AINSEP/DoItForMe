import { revisionBinding, CommandRefusal, StaleInverseError } from '@difm/commands';
import { command, jsonOutput, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import { z } from 'zod';
import { taskIdInput, taskRecord, taskStatus, taskUpdateInput, type Task } from '@difm/contracts';
import { dependenciesOnly } from '../core/dependency-edits.ts';
import type { TaskService } from '../adapters/tasks/service.ts';

// A marked result hides the outside text, so undo compares the saved record that result stands for.
function savedResult(tasks: TaskService, expected: Task): Task {
  if (expected.externalContent === undefined) return expected;
  const current = tasks.detail(expected).task;
  if (current.updatedAt !== expected.updatedAt) throw new StaleInverseError('This task changed since the command ran.');
  return current;
}

/** The task state an approval shows. Prerequisites count by ID, so their own edits do not count here. */
function reviewRevision(task: Task, digest: TaskService['digest']) {
  return digest({ text: JSON.stringify({ ...task, waitsFor: task.waitsFor?.map(({ id }) => id) }) });
}

const planTarget = z.object({ id: z.uuid() });

/** What a plan checklist remembers for each status change, so a later change to the task asks again. */
export function bindTaskPlanRevision(tasks: Pick<TaskService, 'detail' | 'digest'>) {
  return ({ tool, target }: { tool: string; target: unknown }) => {
    const parsed = planTarget.safeParse(target);
    if (tool !== 'task.confirmStatus' || !parsed.success) return;
    try { return reviewRevision(tasks.detail(parsed.data).task, tasks.digest); } catch (error) {
      // A task that cannot be read has no state to hold, so its own card asks.
      if (error instanceof Error) return;
      throw error;
    }
  };
}

export function registerTaskEdit({ registry, tasks }: { registry: DesktopRegistry; tasks: TaskService }) {
  registry.register(command({
    id: 'task.update', description: 'Update fields, status, or dependencies on an existing task.\nUse when: Editing a task\'s title, fields, sourceUrl, reason, evidence, or non-human-gated status (fields are merged with existing values).\nDon\'t use when: Setting a status listed in task.types humanStatuses — use task.confirmStatus instead; recording "submitted" (owner-only in the app); updating a checklist step — use task.setStep instead; creating a new task — use task.create instead.\nArguments: Required id (task UUID from task.list or task.get), plus any optional fields to merge: title (1-120 chars), status, fields (key-value map), sourceUrl (HTTP/HTTPS URL or null), reason (text or null), evidence (text or null), and dependencyIds (up to 50 distinct prerequisite task IDs; replaces the list; [] clears it). For To-dos, due (YYYY-MM-DD) and priority (low, normal, or high) also work at the top level, as in task.create. For a due time use fields["due-date"] with an offset timestamp.\nReturns: Updated taskRecord with id, typeId, title, status, fields, sourceUrl, reason, evidence, browserAccess, waitsFor prerequisites, createdAt, and updatedAt.\nSide effects: Persists the merged task update in the local database (undoable via inverse restore). Does not run task steps or perform external actions.\nFails when: Throws CommandRefusal with code INPUT if the task or type is unavailable, status requires human confirmation or is "submitted", or fields are invalid; StaleInverseError if undo detects a later change; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: edit task, update to-do, change task status, task dependencies, waits for. Examples: "Mark my buy stamps to-do as done"; "Update the due date and notes on that task".',
    input: taskUpdateInput, output: taskRecord, risk: 'local-reversible',
    apply: (input, { actor }) => tasks.forActor({ task: tasks.update({ input, actor }), actor }),
    inverse: (input, { actor }) => {
      const previous = tasks.detail(input).task;
      return (expected) => () => tasks.restore({ previous, expected: savedResult(tasks, expected), actor, dependenciesOnly: dependenciesOnly(input) });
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
    id: 'task.confirmStatus', approvalCopy: { title: 'Change this task’s status?', summary: 'Sets the task to the new status shown. Nothing is sent outside the app.', actionVerb: 'Change status' }, description: 'Request owner confirmation for a status-only update to a human-gated task status.\nUse when: Moving a task into a status listed in task.types humanStatuses (excluding "submitted") that requires explicit owner approval.\nDon\'t use when: Changing a status that does not require owner review or editing task fields — use task.update instead; recording "submitted" (must be done by the owner in the app).\nArguments: Required id (task UUID from task.list or task.get) and status (a taskStatus in the task type\'s humanStatuses, never "submitted").\nReturns: Updated taskRecord with the confirmed status and updatedAt timestamp.\nSide effects: Prompts the owner with before/after status labels and updates only the task status upon approval. Never performs external actions or sets "submitted".\nFails when: Throws CommandRefusal with code INPUT if status is not in humanStatuses, task is already in a human-confirmed/submitted status, or id/status is invalid; CHANGED if the task changed during approval; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: confirm task status, approve status change, gated task status. Examples: "Ask me to confirm moving this application to ready to submit"; "Confirm the status change on that task".',
    input: statusInput, output: taskRecord, risk: 'external',
    approvalBinding: revisionBinding('1', 'task.confirmStatus', statusInput, (input, caller) => JSON.stringify(target(input, caller)), 'input'),
    approval: (input, caller) => {
      const { task, before, after } = target(input, caller);
      return { title: 'Confirm task status?', detail: task.title + '\n' + before + ' → ' + after, confirmLabel: 'Confirm', revision: reviewRevision(task, tasks.digest) };
    },
    apply: (input, caller) => {
      target(input, caller);
      return tasks.forActor({ task: tasks.update({ input, actor: caller.actor, reviewedStatus: true }), actor: caller.actor });
    },
  }));
}
