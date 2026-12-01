import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MCP_CHANNELS, mcpGrantInput, mcpSourceId, mcpSourceInput } from '../contracts/external-mcp.ts';
import type { ExternalMcp } from './external-mcp.ts';

export function registerExternalMcpIpc({ ipcMain, mcp, assertSender }: {
  ipcMain: Pick<IpcMain, 'handle'>; mcp: ExternalMcp; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const handle = ({ channel, action }: { channel: string; action: (input: unknown) => unknown }) => {
    ipcMain.handle(channel, (event, input: unknown) => {
      assertSender({ event });
      return action(input);
    });
  };
  handle({ channel: MCP_CHANNELS.list, action: () => mcp.list() });
  handle({ channel: MCP_CHANNELS.add, action: (input) => mcp.add(mcpSourceInput.parse(input)) });
  handle({ channel: MCP_CHANNELS.check, action: (input) => mcp.check(mcpSourceId.parse(input)) });
  handle({ channel: MCP_CHANNELS.grant, action: (input) => mcp.grant(mcpGrantInput.parse(input)) });
  handle({ channel: MCP_CHANNELS.remove, action: (input) => mcp.remove(mcpSourceId.parse(input)) });
}
