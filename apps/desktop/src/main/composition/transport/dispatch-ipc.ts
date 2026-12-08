import type { Diagnostics } from '../diagnostics/index.ts';
import type { ServicePorts } from '../ports.ts';

export function dispatchIpc({ ipcMain, dispatch }: {
  ipcMain: ServicePorts['ipcMain']; dispatch: Diagnostics['dispatch'];
}): ServicePorts['ipcMain'] {
  return { handle: (channel, handler) => {
    // This name comes from the registrar, not the IPC payload or browser URL.
    const operation = 'ipc.' + channel.replaceAll(':', '.');
    ipcMain.handle(channel, (event, ...args) => dispatch(operation, () => handler(event, ...args)));
  } };
}
