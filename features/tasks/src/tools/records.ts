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
  registry.register(command({ output: jsonOutput, id: 'task.types', description: 'Read task type definitions, fields and human gates.', input: emptyInput, risk: 'read',
    apply: (_, { actor }) => tasks.types.list().filter(({ enabled }) => actor === 'user' || enabled).map((type) =>
      tracker.available({ typeId: type.id, pluginId: type.pluginId }) ? { ...type, trackerImport: true } : type) }));
  registry.register(command({ id: 'task.list',
    description: 'List tasks by text in the title or notes (query), type, status, inbox or due date. Returns rows and the total matching count before pagination. Use limit and offset to page (100 by default in chat). Use status open to omit completed tasks. Due accepts an ISO date, a range, or a relative window. Sort by due or due-asc for earliest first.',
    input: taskQueryInput, output: z.strictObject({ rows: z.array(taskRecord), total: z.number().int().nonnegative() }),
    risk: 'read', example: { query: 'stamps', status: 'open', due: 'this-week', sort: 'due-asc' },
    apply: (input, caller) => caller.actor === 'user' ? queryTasks(input, caller)
      : redactData(queryTasks({ ...input, limit: input.limit ?? 100 }, caller)) }));
  registry.register(command({ output: jsonOutput, id: 'task.get', description: 'Read a task with its steps, drafts and activity.', input: taskIdInput, risk: 'read',
    apply: (input, { actor }) => { tasks.typeFor({ ...input, actor }); return tasks.detail(input); } }));
  registry.register(command({ id: 'task.create', description: 'Create a To-do with a title, optional ISO date in due and low, normal or high priority. If the request gives a time but no date, record the time in the title or reason without guessing a date. For a date and time use an ISO timestamp with offset in fields.due-date. A single To-do explicitly requested by the user can use looked-up facts without attaching source evidence. Omit sourceUrl, evidence and source-* fields for that plain To-do. Use Action Items review to extract tasks from a document. For a different type use task.types.',
    example: { title: 'Buy stamps' },
    input: taskCreateInput, output: taskRecord, risk: 'local-reversible', apply: (input, { actor }) => tasks.create({ input, actor }) }));
  const trashTask = ({ id }: { id: string }, { actor }: C) => {
    tasks.assertDeletable({ id, actor });
    return tasks.detail({ id }).task;
  };
  registry.register(command({ output: jsonOutput, id: 'task.delete', description: 'Move a task or To-do to Trash after approval in chat.', input: taskIdInput, risk: 'destructive',
    approvalBinding: revisionBinding('1', 'task.delete', taskIdInput, (input, caller) => JSON.stringify(trashTask(input, caller))),
    approval: (input, caller) => previewTrash(trashTask(input, caller).title),
    apply: ({ id }, caller) => {
      tasks.assertDeletable({ id, actor: caller.actor });
      move(id, caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.setStep', description: 'Change a step from task.get while observing its human gates. Omit notes to keep them or pass null to clear them.', input: stepInput,
    risk: 'local-reversible', example: { id: '00000000-0000-4000-8000-000000000000', key: 'check', state: 'done' },
    apply: (input, { actor }) => tasks.step({ input, actor }) }));
}
