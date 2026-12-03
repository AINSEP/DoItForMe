import { redactData } from '../../contracts/redaction.ts';
import type { TrashService } from '../trash/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { TASK_CHANNELS, stepInput, taskCreateInput,
  taskIdInput, taskListInput, taskRecord } from '../../contracts/tasks.ts';
import { command, userCall, type DesktopRegistry } from '../commands/service.ts';
import { emptyInput, registerAction } from '../commands/actions.ts';
import type { bindTrackerImport } from './tracker.ts';
type Tracker = ReturnType<typeof bindTrackerImport>;
import type { TaskService } from './service.ts';

function registerTaskRecords({ registry, tasks, tracker, trash }: { registry: DesktopRegistry; tasks: TaskService; tracker: Tracker; trash: TrashService }) {
  registerAction(registry, { id: 'task.types', description: 'Read task type definitions, fields and human gates.', input: emptyInput, risk: 'read',
    apply: (_, { actor }) => tasks.types.list().filter(({ enabled }) => actor === 'user' || enabled).map((type) =>
      actor === 'user' && tracker.available({ typeId: type.id, pluginId: type.pluginId }) ? { ...type, trackerImport: true } : type) });
  registerAction(registry, { id: 'task.list', description: 'List tasks by title query, type, status, inbox or due date. Use limit and offset to page (100 by default in chat). Due supports an ISO date, a date range, or relative values like this-week. Sort by due to see earliest deadlines first.',
    input: taskListInput, risk: 'read', example: { query: 'stamps', due: 'this-week', sort: 'due' },
    apply: (input, { actor, timeZone }) => {
      if (actor === 'user') return tasks.list(input, { timeZone });
      if (input.typeId) tasks.types.requireEnabled({ id: input.typeId });
      const enabled = new Set(tasks.types.list().filter((type) => type.enabled).map(({ id }) => id));
      return redactData(tasks.list({ ...input, limit: input.limit ?? 100 }, { timeZone, visible: ({ typeId }) => enabled.has(typeId) }));
    } });
  registerAction(registry, { id: 'task.get', description: 'Read a task with its steps, drafts and activity.', input: taskIdInput, risk: 'read',
    apply: (input, { actor }) => { tasks.typeFor({ ...input, actor }); return tasks.detail(input); } });
  registry.register(command({ id: 'task.create', description: 'Create a To-do with a title, optional ISO due date and low, normal or high priority. For a different type, use its ID and fields from task.types.',
    example: { title: 'Buy stamps' },
    input: taskCreateInput, output: taskRecord, risk: 'local-reversible', apply: (input, { actor }) => tasks.create({ input, actor }) }));
  registerAction(registry, { id: 'task.delete', description: 'Move a task or To-do to Trash.', input: taskIdInput, risk: 'local-reversible',
    apply: ({ id }, caller) => {
      tasks.assertDeletable({ id, actor: caller.actor });
      trash.move('task', [id], caller);
    } });
  registerAction(registry, { id: 'task.setStep', description: 'Change a step from task.get while observing its human gates. Omit notes to keep them or pass null to clear them.', input: stepInput,
    risk: 'local-reversible', example: { id: '00000000-0000-4000-8000-000000000000', key: 'check', state: 'done' },
    apply: (input, { actor }) => tasks.step({ input, actor }) });
}

const commands = {
  delete: 'delete', types: 'types', list: 'list', detail: 'get', create: 'create', update: 'update', step: 'setStep',
  approve: 'approveDraft', references: 'references', saveReference: 'saveReference',
  previewTracker: 'previewTracker', confirmTracker: 'confirmTracker',
} as const;

export function registerTaskIpc({ ipcMain, tasks, tracker, assertSender, registry, trash }: {
  ipcMain: Pick<IpcMain, 'handle'>; tasks: TaskService; tracker: Tracker; registry: DesktopRegistry; trash: TrashService; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  registerTaskRecords({ registry, tasks, tracker, trash });
  for (const [key, suffix] of Object.entries(commands)) {
    const channel = TASK_CHANNELS[key as keyof typeof commands];
    ipcMain.handle(channel, async (event, input: unknown) => {
      assertSender({ event });
      const output = await registry.invoke('task.' + suffix, input ?? {}, userCall());
      return output ?? undefined;
    });
  }
}
