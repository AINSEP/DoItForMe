import { redactSecrets } from '../../../contracts/redaction.ts';
import type { ServicePorts } from '../ports.ts';

export function redactedIpc(ipcMain: ServicePorts['ipcMain']): ServicePorts['ipcMain'] {
  return { handle: (channel, handler) => ipcMain.handle(channel, async (event, ...args) => {
    try { return await handler(event, ...args); }
    catch (error) {
      throw new Error(redactSecrets({ input: error instanceof Error ? error.message : 'The local DIFM request failed.' }));
    }
  }) };
}
