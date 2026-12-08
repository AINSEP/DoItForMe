import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { taskOpenChannel } from '@difm/contracts';
import { registerTaskNavigation as registerNavigation } from '@difm/tasks/tools';
import { userCall, type DesktopRegistry } from '../../../main/commands/service.ts';

export function registerTaskNavigation({ ipcMain, assertSender, registry, ...ports }: Omit<Parameters<typeof registerNavigation>[0], 'registry'> & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; registry: DesktopRegistry;
}) {
  registerNavigation({ registry, ...ports });
  ipcMain.handle(taskOpenChannel, (event, input: unknown) => {
    assertSender({ event });
    return registry.invoke('task.open', input, userCall());
  });
}
