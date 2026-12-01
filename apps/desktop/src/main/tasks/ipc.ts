import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { TASK_CHANNELS, referenceScope, referenceWriteInput, stepInput, taskCreateInput,
  taskIdInput, taskListInput, taskUpdateInput } from '../../contracts/tasks.ts';
import { trackerConfirmInput, trackerPreviewInput } from '../../contracts/tracker.ts';
import type { bindTrackerImport } from './tracker.ts';
import type { TaskService } from './service.ts';

export function registerTaskIpc({ ipcMain, tasks, tracker, assertSender }: {
  ipcMain: Pick<IpcMain, 'handle'>; tasks: TaskService; tracker: ReturnType<typeof bindTrackerImport>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const handle = ({ channel, action }: { channel: string; action: (input: unknown) => unknown }) => {
    ipcMain.handle(channel, (event, input: unknown) => {
      assertSender({ event });
      return action(input);
    });
  };
  handle({ channel: TASK_CHANNELS.previewTracker, action: (input) => tracker.preview(trackerPreviewInput.parse(input)) });
  handle({ channel: TASK_CHANNELS.confirmTracker, action: (input) => tracker.confirm(trackerConfirmInput.parse(input)) });
  handle({ channel: TASK_CHANNELS.types, action: () => tasks.types.list().map((type) => tracker.available({ typeId: type.id, pluginId: type.pluginId }) ? { ...type, trackerImport: true } : type) });
  handle({ channel: TASK_CHANNELS.list, action: (input) => tasks.list(taskListInput.parse(input)) });
  handle({ channel: TASK_CHANNELS.detail, action: (input) => tasks.detail(taskIdInput.parse(input)) });
  handle({ channel: TASK_CHANNELS.create, action: (input) => tasks.create({ input: taskCreateInput.parse(input), actor: 'user' }) });
  handle({ channel: TASK_CHANNELS.update, action: (input) => tasks.update({ input: taskUpdateInput.parse(input), actor: 'user' }) });
  handle({ channel: TASK_CHANNELS.step, action: (input) => tasks.step({ input: stepInput.parse(input), actor: 'user' }) });
  handle({ channel: TASK_CHANNELS.approve, action: (input) => tasks.approve(taskIdInput.parse(input)) });
  handle({ channel: TASK_CHANNELS.references, action: (input) => ({
    answers: tasks.references.answers(referenceScope.partial().parse(input)), facts: tasks.references.facts(), sites: tasks.references.sites(),
  }) });
  handle({ channel: TASK_CHANNELS.saveReference, action: (input) => {
    const reference = referenceWriteInput.parse(input);
    if (reference.kind === 'answer' && reference.typeId) tasks.types.get({ id: reference.typeId });
    tasks.references.save(reference);
  } });
}
