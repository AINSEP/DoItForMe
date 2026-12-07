import type { TrashService } from './trash/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { MCP_CHANNELS, mcpCredentialInput, mcpGrantInput, mcpSourceId, mcpSourceInput } from '../contracts/external-mcp.ts';
import { emptyInput, jsonOutput, command } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import type { ExternalMcp } from './external-mcp.ts';

function bindIntegrations({ registry, mcp, trash }: { registry: DesktopRegistry; mcp: ExternalMcp; trash: TrashService }) {
  const revision = ({ id }: { id: string }) => JSON.stringify(mcp.list().find((source) => source.id === id) ?? null);
  registry.register(command({ output: jsonOutput, id: 'integration.list', description: 'List configured integrations, status, and granted tools.',
    input: emptyInput, risk: 'read', apply: (_, { actor }) => actor === 'user' ? mcp.list() : mcp.list().map(({ credential: _credential, ...source }) => source) }));
  registry.register(command({ output: jsonOutput, id: 'integration.add', description: 'Add a user-configured external MCP server.',
    input: mcpSourceInput, risk: 'external', uiOnly: true, apply: mcp.add }));
  registry.register(command({ output: jsonOutput, id: 'integration.check', description: 'Check a configured external MCP server.',
    input: mcpSourceId, risk: 'external', revision, apply: mcp.check }));
  registry.register(command({ output: jsonOutput, id: 'integration.grant', description: 'Set or revoke a permission on one advertised integration tool.',
    input: mcpGrantInput, risk: 'external', revision, apply: mcp.grant }));
  const source = ({ id }: { id: string }) => mcp.list().find((item) => item.id === id);
  registry.register(command({ output: jsonOutput, id: 'integration.remove', description: 'Move a user-configured integration to Trash or disconnect a plugin-managed account.',
    input: mcpSourceId, risk: 'local-reversible', riskFor: (input) => source(input)?.pluginManaged ? 'destructive' : 'local-reversible', revision,
    apply: (input, caller) => {
      const current = source(input);
      if (!current) throw new Error('This integration is unavailable.');
      if (current.pluginManaged) { mcp.remove(input); return; }
      trash.move('integration', [input.id], caller);
      mcp.disconnectServer(input);
    } }));
  registry.register(command({ output: jsonOutput, id: 'integration.credential', description: 'Attach a vault credential reference to an integration.',
    input: mcpCredentialInput, risk: 'secret', uiOnly: true, apply: (input) => mcp.attachCredential(input) }));
}

export function registerExternalMcpIpc({ ipcMain, mcp, assertSender, registry, trash }: {
  ipcMain: Pick<IpcMain, 'handle'>; mcp: ExternalMcp; registry: DesktopRegistry; trash: TrashService; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  bindIntegrations({ registry, mcp, trash });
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
