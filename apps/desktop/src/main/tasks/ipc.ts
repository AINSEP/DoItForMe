import type { TrashService } from '../trash/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { TASK_CHANNELS, referenceScope, referenceWriteInput, stepInput, taskCreateInput,
  taskIdInput, taskListInput, taskRecord, todoTypeId } from '../../contracts/tasks.ts';
import { trackerConfirmInput, trackerPreviewInput } from '../../contracts/tracker.ts';
import { command, userCall, type DesktopRegistry } from '../commands/service.ts';
import { emptyInput, registerAction } from '../commands/actions.ts';
import type { bindTrackerImport } from './tracker.ts';
type Tracker = ReturnType<typeof bindTrackerImport>;
import type { TaskService } from './service.ts';

function registerTaskRecords({ registry, tasks, tracker, trash }: { registry: DesktopRegistry; tasks: TaskService; tracker: Tracker; trash: TrashService }) {
  registerAction(registry, { id: 'task.types', description: 'Read task type definitions, fields and human gates.', input: emptyInput, risk: 'read',
    apply: (_, { actor }) => tasks.types.list().filter(({ enabled }) => actor === 'user' || enabled).map((type) =>
      actor === 'user' && tracker.available({ typeId: type.id, pluginId: type.pluginId }) ? { ...type, trackerImport: true } : type) });
  registerAction(registry, { id: 'task.list', description: 'List tasks by type, status or inbox.', input: taskListInput, risk: 'read',
    apply: (input, { actor }) => {
      if (actor === 'user') return tasks.list(input);
      if (input.typeId) tasks.types.requireEnabled({ id: input.typeId });
      const enabled = new Set(tasks.types.list().filter((type) => type.enabled).map(({ id }) => id));
      return tasks.list(input).filter(({ typeId }) => enabled.has(typeId));
    } });
  registerAction(registry, { id: 'task.get', description: 'Read a task with its steps, drafts and activity.', input: taskIdInput, risk: 'read',
    apply: (input, { actor }) => { tasks.typeFor({ ...input, actor }); return tasks.detail(input); } });
  // An assistant-made To-do waits for the owner's approval, like a document-derived one in Action Items.
  const approvedTodo = (typeId: string, actor: string) => actor === 'agent' && typeId === todoTypeId;
  registry.register(command({ id: 'task.create', description: 'Create a local task. Read its type definition first. '
    + 'A To-do (typeId "to-do") created by the assistant asks the owner to approve it first.',
    input: taskCreateInput, output: taskRecord, risk: 'local-reversible',
    riskFor: ({ typeId }, { actor }) => approvedTodo(typeId, actor) ? 'external' : 'local-reversible',
    approval: ({ title }) => ({ title: `Add the To-do "${title}"?`, detail: title, confirmLabel: 'Add To-do' }),
    apply: (input, { actor }) => tasks.create({ input, actor, approved: approvedTodo(input.typeId, actor) }) }));
  registerAction(registry, { id: 'task.delete', description: 'Move a task or To-do to Trash.', input: taskIdInput, risk: 'local-reversible',
    apply: ({ id }, caller) => {
      tasks.assertDeletable({ id, actor: caller.actor });
      trash.move('task', [id], caller);
    } });
  registerAction(registry, { id: 'task.setStep', description: 'Change a task step while observing its human gates.', input: stepInput,
    risk: 'local-reversible', apply: (input, { actor }) => tasks.step({ input, actor }) });
  registerAction(registry, { id: 'task.approveDraft', description: 'Approve a task draft.', input: taskIdInput,
    risk: 'local-reversible', uiOnly: true, apply: tasks.approve });
}

function registerTaskReferences({ registry, tasks, tracker }: { registry: DesktopRegistry; tasks: TaskService; tracker: Tracker }) {
  registerAction(registry, { id: 'task.references', description: 'Read task answers, user facts and domain notes.', input: referenceScope.partial(),
    risk: 'read', uiOnly: true, apply: (input) => ({
      answers: tasks.references.answers(input), facts: tasks.references.facts(), sites: tasks.references.sites(),
    }) });
  registerAction(registry, { id: 'task.saveReference', description: 'Record a user-authored answer, fact or site note.', input: referenceWriteInput,
    risk: 'local-reversible', uiOnly: true, apply: (reference) => {
      if (reference.kind === 'answer' && reference.typeId) tasks.types.get({ id: reference.typeId });
      tasks.references.save(reference);
    } });
  registerAction(registry, { id: 'task.previewTracker', description: 'Preview tasks from a user-provided tracker.', input: trackerPreviewInput,
    risk: 'local-reversible', uiOnly: true, apply: tracker.preview });
  registerAction(registry, { id: 'task.confirmTracker', description: 'Import reviewed rows from a tracker preview.', input: trackerConfirmInput,
    risk: 'bulk', uiOnly: true, apply: tracker.confirm });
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
  registerTaskReferences({ registry, tasks, tracker });
  for (const [key, suffix] of Object.entries(commands)) {
    const channel = TASK_CHANNELS[key as keyof typeof commands];
    ipcMain.handle(channel, async (event, input: unknown) => {
      assertSender({ event });
      const output = await registry.invoke('task.' + suffix, input ?? {}, userCall());
      return output ?? undefined;
    });
  }
}
