import { eventTaskContext } from '../adapters/event-links/source.ts';
import { revisionBinding, defineCommand, type ApprovalPreview } from '@difm/commands';
import { emptyInput, jsonOutput, type TaskCommandCaller, type TaskCommandSink } from './shared.ts';
import { redactData } from '@difm/contracts';
import { z } from 'zod';
import { stepInput, taskCreateInput,
  taskIdInput, taskRecord, type Task } from '@difm/contracts';
import { taskQueryInput, type TaskQuery } from '@difm/contracts';
import type { bindTrackerImport } from '../adapters/tasks/tracker.ts';
type Tracker = ReturnType<typeof bindTrackerImport>;
import type { TaskService } from '../adapters/tasks/service.ts';

type QueryTasks<C extends TaskCommandCaller> = (input: TaskQuery, caller: C) => { rows: Task[]; total: number };

export function registerTaskRecords<C extends TaskCommandCaller>({ registry, tasks, tracker, move, previewTrash, queryTasks }: {
  registry: TaskCommandSink<C>; tasks: TaskService; tracker: Tracker; move: (id: string, caller: C) => void; previewTrash: (title: string) => ApprovalPreview; queryTasks: QueryTasks<C>;
}) {
  const command = defineCommand<C>();
  registry.register(command({ output: jsonOutput, id: 'task.types', description: 'List installed task type definitions along with their fields, statuses, steps, human gates, and tracker import availability.\nUse when: Discovering available task types, custom field keys, step keys, or human-gated statuses before creating or updating a non-To-do task.\nDon\'t use when: Listing actual task records — use task.list instead; reading one task’s details — use task.get instead.\nArguments: None (empty object {}).\nReturns: Array of ListedTaskType objects with id, name, plural, fields, statuses, steps, humanStatuses, artifacts, readOnlyExternalTools, rules, pluginId, installed, enabled, and optional trackerImport: true (agent callers see enabled types only).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected arguments, or UNAVAILABLE if disabled.\nKeywords: task types, task templates, task schema fields. Examples: "What task types are available?"; "Show the custom fields and steps for this task type".', input: emptyInput, risk: 'read',
    apply: (_, { actor }) => tasks.types.list().filter(({ enabled }) => actor === 'user' || enabled).map((type) =>
      tracker.available({ typeId: type.id, pluginId: type.pluginId }) ? { ...type, trackerImport: true } : type) }));
  registry.register(command({ id: 'task.list',
    description: 'List tasks filtered by title text, task type, status, inbox state, due date window, or dependency readiness, with sorting and pagination.\nUse when: Finding tasks, checking upcoming or overdue to-dos, filtering open or inbox ("Needs you") items, or looking up a task id before calling task.get, task.update, task.setStep, or task.delete.\nDon\'t use when: Reading a known task’s steps, drafts, and activity — use task.get instead; listing task type definitions — use task.types instead; opening a task view in the UI — use task.open instead.\nArguments: query (optional title substring up to 120 chars), typeId (optional task type ID from task.types), status (optional status or "open" to exclude completed tasks), inbox (optional boolean for waiting-on-you / ready-to-submit items), readiness (optional: "ready" when every prerequisite is done, or "waiting"), due (optional ISO date, relative window like "today" / "tomorrow" / "this-week" / "next-week" / "next-7-days" / "overdue" / "none", or { from, to } date range), sort (optional: "due", "due-asc", "due-desc", "updated", "title"), limit (optional 1–500; defaults to 100 in chat), offset (optional non-negative integer), excludeIds (optional task IDs to omit before paging).\nReturns: Object { rows: Task[], total } where total is the matching count before pagination; waitsFor lists the prerequisites (redacted for agent callers).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid filters or reversed due date range, or UNAVAILABLE if disabled.\nKeywords: list tasks, search to-dos, upcoming due tasks. Examples: "Show my open to-dos due this week"; "Find tasks mentioning stamps".',
    input: taskQueryInput, output: z.strictObject({ rows: z.array(taskRecord.extend({ externalContent: z.unknown().optional() })), total: z.number().int().nonnegative() }),
    risk: 'read', example: { query: 'stamps', status: 'open', due: 'this-week', sort: 'due-asc' },
    apply: (input, caller) => caller.actor === 'user' ? queryTasks(input, caller)
      : assistantTaskList(tasks, queryTasks({ ...input, limit: input.limit ?? 100 }, caller)) }));
  registry.register(command({ output: jsonOutput, id: 'task.get', description: 'Read a single task’s full record along with its execution state, steps, draft artifacts, and activity events.\nUse when: Inspecting a task’s step keys, current status, drafts, notes, or event log after locating its id with task.list.\nDon\'t use when: Searching or browsing multiple tasks — use task.list instead; opening the task page in the desktop UI — use task.open instead.\nArguments: id (required task UUID from task.list or task.create).\nReturns: Object { task, execution, steps, artifacts, events }; task.waitsFor lists prerequisite IDs, titles and statuses.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid id, Error if the task does not exist or its task type is disabled for the agent, or UNAVAILABLE if disabled.\nKeywords: get task details, inspect task steps, read task activity. Examples: "Show me the steps and drafts for this task"; "Read the full details of that to-do".', input: taskIdInput, risk: 'read',
    apply: (input, { actor }) => {
      tasks.typeFor({ ...input, actor });
      const detail = tasks.detail(input);
      if (actor === 'user') return detail;
      const { eventSource, ...record } = detail;
      return { ...record, ...eventTaskContext(tasks.forActor({ task: detail.task, actor }), eventSource) };
    } }));
  registry.register(command({ id: 'task.create', description: 'Create a new To-do or typed task record with title, optional due date, priority, and type-specific fields.\nUse when: Creating a single To-do explicitly requested by the user (record time-without-date in the title/reason rather than guessing a date; use ISO timestamp with offset in fields["due-date"] for date+time; omit sourceUrl, evidence, and source-* fields for a plain To-do) or creating a task of a type from task.types.\nDon\'t use when: Extracting multiple action items from a document — use Action Items review instead; editing an existing task — use task.update or task.setStep instead; jotting a quick board sticky note — use stickies.create instead.\nArguments: title (required), optional typeId (defaults to "to-do"; check task.types for other types), due (optional ISO date), priority (optional: "low", "normal", "high"), fields (optional record of task type fields), dependencyIds (optional list of up to 50 distinct prerequisite task IDs from task.list), and other taskCreateInput fields.\nReturns: Created Task record including id, typeId, title, status, due, priority, and fields.\nSide effects: Inserts the new task and initializes its steps in SQLite, then notifies listeners.\nFails when: Throws CommandRefusal with code INPUT on invalid fields/dates, Error if the task type is unknown or disabled or required fields are missing, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: create task, add to-do, new reminder. Examples: "Add a to-do to buy stamps"; "Create a high-priority task due Friday".',
    example: { title: 'Buy stamps' },
    input: taskCreateInput, output: taskRecord, risk: 'local-reversible', apply: (input, { actor }) => tasks.forActor({ task: tasks.create({ input, actor }), actor }) }));
  const trashTask = ({ id }: { id: string }, { actor }: C) => {
    tasks.assertDeletable({ id, actor });
    return tasks.detail({ id }).task;
  };
  registry.register(command({ output: jsonOutput, id: 'task.delete', description: 'Move a task or To-do to Trash after owner approval in chat.\nUse when: The user explicitly asks to delete or remove a task or to-do.\nDon\'t use when: Marking a task completed or skipped — use task.update instead; permanently purging or restoring an already-trashed task — use trash.purge or trash.restore instead.\nArguments: id (required task UUID from task.list or task.get).\nReturns: Undefined/null on success.\nSide effects: Moves the task record to Trash. Requires owner confirmation in chat (destructive risk with revision-bound approval preview).\nFails when: Throws CommandRefusal with code INPUT on invalid id, CHANGED if the task changed during approval, CommandApprovalError if declined/cancelled, Error if the task is unavailable, currently locked by execution, or in a human-confirmed/submitted status that only the user can delete, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: delete task, remove to-do, trash task. Examples: "Delete the buy stamps to-do"; "Move that duplicate task to Trash".', input: taskIdInput, risk: 'destructive',
    approvalBinding: revisionBinding('1', 'task.delete', taskIdInput, (input, caller) => JSON.stringify(trashTask(input, caller))),
    approval: (input, caller) => previewTrash(trashTask(input, caller).title),
    apply: ({ id }, caller) => {
      tasks.assertDeletable({ id, actor: caller.actor });
      move(id, caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.setStep', description: 'Update the state or notes of a specific step on an existing task while respecting human-only step gates.\nUse when: Checking off, updating, or adding/clearing notes on one of a task’s steps whose key was read from task.get.\nDon\'t use when: Updating top-level task fields like title, due date, or overall status — use task.update instead; reading steps without editing — use task.get instead.\nArguments: id (required task UUID from task.list/task.get), key (required step key from task.get), state (required step state such as "done"), notes (optional string to set, null to clear, or omit to preserve existing notes).\nReturns: Updated step record { key, state, notes?, ... }.\nSide effects: Updates the step row in SQLite, appends an activity log entry, and notifies listeners.\nFails when: Throws CommandRefusal with code INPUT on invalid id/key/state, Error if the task or step does not exist, the step is human-only when called by the agent, the task type is disabled, or execution blocks writes, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: update task step, check off step, mark step done. Examples: "Mark the check step done on this task"; "Add a note to the review step of my task".', input: stepInput,
    risk: 'local-reversible', example: { id: '00000000-0000-4000-8000-000000000000', key: 'check', state: 'done' },
    apply: (input, { actor }) => tasks.step({ input, actor }) }));
}

function assistantTaskList(tasks: TaskService, page: { rows: Task[]; total: number }) {
  return redactData({ ...page, rows: page.rows.map((task) => {
    const projected = eventTaskContext(task, tasks.eventSource(task.id));
    return { ...projected.task, externalContent: projected.externalContent };
  }) });
}
