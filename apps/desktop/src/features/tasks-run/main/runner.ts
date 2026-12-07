import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { taskExecutionChannel, taskExecutionInput } from '@difm/contracts';
import { registerTaskRunner } from '@difm/tasks/tools';
import { userCall, type DesktopRegistry } from '../../../main/commands/service.ts';

export { supportsTaskRuns } from '@difm/tasks/tools';

export function registerTaskRunnerIpc({ ipcMain, assertSender, registry, ...ports }: Omit<Parameters<typeof registerTaskRunner>[0], 'registry'> & {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const drain = registerTaskRunner({ registry, ...ports });
  ipcMain.handle(taskExecutionChannel, async (event, input: unknown) => {
    assertSender({ event });
    const { action, ...target } = taskExecutionInput.parse(input);
    if (action === 'run') return registry.invoke('task.run', target, userCall());
    if (action === 'refresh') return registry.invoke('taskRun.refresh', target, userCall());
    return registry.invoke('taskRun.review', { ...target, decision: action }, userCall());
  });
  return drain;
}
