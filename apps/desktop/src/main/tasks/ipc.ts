import { createCheckedIpc } from '../composition/transport/handle-ipc.ts';
import { registerTaskRecords } from '@difm/tasks/tools';
import type { bindTrackerImport, TaskService } from '../composition/bridges/tasks-persistence.ts';
import { TASK_CHANNELS, type TaskQuery, type Task } from '@difm/contracts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { userCall, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { moveToTrashReview } from '../trash/ipc.ts';
import type { TrashService } from '../composition/bridges/admin-storage.ts';

type QueryTasks = (input: TaskQuery, caller: CommandCaller) => { rows: Task[]; total: number };
type Tracker = ReturnType<typeof bindTrackerImport>;

const commands = {
  delete: 'delete', types: 'types', list: 'list', detail: 'get', create: 'create', update: 'update', step: 'setStep',
  approve: 'approveDraft', references: 'references', saveReference: 'saveReference',
  previewTracker: 'previewTracker', confirmTracker: 'confirmTracker',
} as const;

export function registerTaskIpc({ ipcMain, tasks, tracker, assertSender, registry, trash, queryTasks }: {
  ipcMain: Pick<IpcMain, 'handle'>; tasks: TaskService; tracker: Tracker; registry: DesktopRegistry; trash: TrashService;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void; queryTasks: QueryTasks;
}) {
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  registerTaskRecords({ registry, tasks, tracker, queryTasks, move: (id, caller) => { trash.move('task', [id], caller); },
    previewTrash: (title) => moveToTrashReview('task', title) });
  for (const [key, suffix] of Object.entries(commands)) {
    const channel = TASK_CHANNELS[key as keyof typeof commands];
    ipc.handleIpc(channel, async (input) => {
      const output = await registry.invoke('task.' + suffix, input ?? {}, userCall());
      if (key === 'list') return (output as ReturnType<QueryTasks>).rows;
      return output ?? undefined;
    });
  }
}
