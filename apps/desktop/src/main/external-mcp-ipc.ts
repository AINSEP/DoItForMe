import { priorFailure, refusalMessage } from './composition/diagnostics/dispatcher.ts';
import { createCheckedIpc } from './composition/transport/handle-ipc.ts';
import type { TrashService } from './composition/bridges/admin-storage.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MCP_CHANNELS } from '../contracts/external-mcp.ts';
import { bindConnectorSearch } from '@difm/extensions/adapters';
import { bindConnectorCommands, bindIntegrationCommands } from '@difm/extensions/tools';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import type { ExternalMcp } from './composition/bridges/extensions-adapters.ts';

export function registerExternalMcpIpc({ ipcMain, mcp, assertSender, registry, trash }: {
  ipcMain: Pick<IpcMain, 'handle'>; mcp: ExternalMcp; registry: DesktopRegistry; trash: TrashService; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  bindIntegrationCommands({ registry, mcp, trash });
  bindConnectorCommands({ registry, search: bindConnectorSearch({ fetch }) });
  ipc.handleIpc(MCP_CHANNELS.list, async () => {
    try {
      return await registry.invoke('integration.list', {}, userCall());
    } catch (error) {
      // Only the message crosses Electron IPC, so the code travels inside it. `cause` keeps the browser host's envelope.
      const failure = priorFailure(error);
      throw failure ? new Error(refusalMessage(failure.error), { cause: error }) : error;
    }
  });
  for (const action of ['add', 'check', 'grant', 'remove', 'credential'] as const) {
    ipc.handleIpc(MCP_CHANNELS[action], async (input) => {
      await registry.invoke('integration.' + action, input, userCall());
    });
  }
}
