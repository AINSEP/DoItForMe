import type { TrashService } from './trash/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MCP_CHANNELS } from '../contracts/external-mcp.ts';
import { bindIntegrationCommands } from '@difm/extensions/tools';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import type { ExternalMcp } from './external-mcp.ts';

export function registerExternalMcpIpc({ ipcMain, mcp, assertSender, registry, trash }: {
  ipcMain: Pick<IpcMain, 'handle'>; mcp: ExternalMcp; registry: DesktopRegistry; trash: TrashService; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  bindIntegrationCommands({ registry, mcp, trash });
  ipcMain.handle(MCP_CHANNELS.list, async (event) => {
    assertSender({ event });
    return registry.invoke('integration.list', {}, userCall());
  });
  for (const action of ['add', 'check', 'grant', 'remove', 'credential'] as const) {
    ipcMain.handle(MCP_CHANNELS[action], async (event, input: unknown) => {
      assertSender({ event });
      await registry.invoke('integration.' + action, input, userCall());
    });
  }
}
