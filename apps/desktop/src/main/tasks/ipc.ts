import { redactData } from '../../contracts/redaction.ts';
import { z } from 'zod';
import { moveToTrashReview } from '../trash/ipc.ts';
import type { TrashService } from '../trash/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { TASK_CHANNELS, stepInput, taskCreateInput,
  taskIdInput, taskRecord, type Task } from '../../contracts/tasks.ts';
import { command, userCall, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { taskQueryInput, type TaskQuery } from '../../features/page-check/contracts/index.ts';
import { emptyInput, jsonOutput } from '../commands/actions.ts';
import type { bindTrackerImport } from './tracker.ts';
type Tracker = ReturnType<typeof bindTrackerImport>;
import type { TaskService } from './service.ts';

type QueryTasks = (input: TaskQuery, caller: CommandCaller) => { rows: Task[]; total: number };

function registerTaskRecords({ registry, tasks, tracker, trash, queryTasks }: {
  registry: DesktopRegistry; tasks: TaskService; tracker: Tracker; trash: TrashService; queryTasks: QueryTasks;
}) {
  registry.register(command({ output: jsonOutput, id: 'task.types', description: 'Read task type definitions, fields and human gates.', input: emptyInput, risk: 'read',
    apply: (_, { actor }) => tasks.types.list().filter(({ enabled }) => actor === 'user' || enabled).map((type) =>
      tracker.available({ typeId: type.id, pluginId: type.pluginId }) ? { ...type, trackerImport: true } : type) }));
  registry.register(command({ id: 'task.list',
    description: 'List tasks by text in the title (query), type, status, inbox or due date. Returns rows and the total matching count before pagination. Use limit and offset to page (100 by default in chat). Use status open to omit completed tasks. Due accepts an ISO date, a range, or a relative window. Sort by due or due-asc for earliest first.',
    input: taskQueryInput, output: z.strictObject({ rows: z.array(taskRecord), total: z.number().int().nonnegative() }),
    risk: 'read', example: { query: 'stamps', status: 'open', due: 'this-week', sort: 'due-asc' },
    apply: (input, caller) => caller.actor === 'user' ? queryTasks(input, caller)
      : redactData(queryTasks({ ...input, limit: input.limit ?? 100 }, caller)) }));
  registry.register(command({ output: jsonOutput, id: 'task.get', description: 'Read a task with its steps, drafts and activity.', input: taskIdInput, risk: 'read',
    apply: (input, { actor }) => { tasks.typeFor({ ...input, actor }); return tasks.detail(input); } }));
  registry.register(command({ id: 'task.create', description: 'Create a To-do with a title, optional ISO date in due and low, normal or high priority. If the request gives a time but no date, record the time in the title or reason without guessing a date. For a date and time use an ISO timestamp with offset in fields.due-date. A single To-do explicitly requested by the user can use looked-up facts without attaching source evidence. Omit sourceUrl, evidence and source-* fields for that plain To-do. Use Action Items review to extract tasks from a document. For a different type use task.types.',
    example: { title: 'Buy stamps' },
    input: taskCreateInput, output: taskRecord, risk: 'local-reversible', apply: (input, { actor }) => tasks.create({ input, actor }) }));
  const trashTask = ({ id }: { id: string }, { actor }: CommandCaller) => {
    tasks.assertDeletable({ id, actor });
    return tasks.detail({ id }).task;
  };
  registry.register(command({ output: jsonOutput, id: 'task.delete', description: 'Move a task or To-do to Trash after approval in chat.', input: taskIdInput, risk: 'destructive',
    revision: (input, caller) => JSON.stringify(trashTask(input, caller)),
    approval: (input, caller) => moveToTrashReview('task', trashTask(input, caller).title),
    apply: ({ id }, caller) => {
      tasks.assertDeletable({ id, actor: caller.actor });
      trash.move('task', [id], caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.setStep', description: 'Change a step from task.get while observing its human gates. Omit notes to keep them or pass null to clear them.', input: stepInput,
    risk: 'local-reversible', example: { id: '00000000-0000-4000-8000-000000000000', key: 'check', state: 'done' },
    apply: (input, { actor }) => tasks.step({ input, actor }) }));
}

const commands = {
  delete: 'delete', types: 'types', list: 'list', detail: 'get', create: 'create', update: 'update', step: 'setStep',
  approve: 'approveDraft', references: 'references', saveReference: 'saveReference',
  previewTracker: 'previewTracker', confirmTracker: 'confirmTracker',
} as const;

export function registerTaskIpc({ ipcMain, tasks, tracker, assertSender, registry, trash, queryTasks }: {
  ipcMain: Pick<IpcMain, 'handle'>; tasks: TaskService; tracker: Tracker; registry: DesktopRegistry; trash: TrashService;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void; queryTasks: QueryTasks;
}) {
  registerTaskRecords({ registry, tasks, tracker, trash, queryTasks });
  for (const [key, suffix] of Object.entries(commands)) {
    const channel = TASK_CHANNELS[key as keyof typeof commands];
    ipcMain.handle(channel, async (event, input: unknown) => {
      assertSender({ event });
      const output = await registry.invoke('task.' + suffix, input ?? {}, userCall());
      if (key === 'list') return (output as ReturnType<QueryTasks>).rows;
      return output ?? undefined;
    });
  }
}
