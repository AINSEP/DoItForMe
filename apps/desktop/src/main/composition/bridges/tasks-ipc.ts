import { taskExecutionChannel, taskOpenChannel } from '@difm/contracts';
import { bindTaskExecution, registerTaskNavigation, registerTaskRunner } from '@difm/tasks/tools';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import type { IpcMain } from 'electron';
import type { AssertSender } from '../transport/handle-ipc.ts';

type Host = { ipcMain: Pick<IpcMain, 'handle'>; assertSender: AssertSender; registry: DesktopRegistry };

export function registerTaskRunnerIpc({ ipcMain, assertSender, registry, ...ports }: Host & Omit<Parameters<typeof registerTaskRunner>[0], 'registry'>) {
  const drain = registerTaskRunner({ registry, ...ports });
  const execute = bindTaskExecution((id, input) => registry.invoke(id, input, userCall()));
  ipcMain.handle(taskExecutionChannel, async (event, input: unknown) => {
    assertSender({ event });
    return execute(input);
  });
  return drain;
}

export function registerTaskNavigationIpc({ ipcMain, assertSender, registry, ...ports }: Host & Omit<Parameters<typeof registerTaskNavigation>[0], 'registry'>) {
  registerTaskNavigation({ registry, ...ports });
  ipcMain.handle(taskOpenChannel, (event, input: unknown) => {
    assertSender({ event });
    return registry.invoke('task.open', input, userCall());
  });
}
