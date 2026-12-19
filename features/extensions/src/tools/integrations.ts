import { revisionBinding, CommandRefusal } from '@difm/commands';
import { mcpCredentialInput, mcpGrantInput, mcpSourceId, mcpSourceInput, type VaultActor } from '@difm/contracts';
import { emptyInput, jsonOutput, command, type DesktopRegistry } from './commands.ts';
import type { ExternalMcp } from '../adapters/external-mcp.ts';

export function bindIntegrationCommands({ registry, mcp, trash }: { registry: DesktopRegistry; mcp: ExternalMcp; trash: { move(collection: string, ids: readonly string[], actor: VaultActor): void } }) {
  const revision = ({ id }: { id: string }) => JSON.stringify(mcp.list().find((source) => source.id === id) ?? null);
  registry.register(command({ output: jsonOutput, id: 'integration.list', description: 'List configured integrations, status, and granted tools.',
    input: emptyInput, risk: 'read', apply: (_, { actor }) => actor === 'user' ? mcp.list() : mcp.list().map(({ credential: _credential, ...source }) => source) }));
  registry.register(command({ output: jsonOutput, id: 'integration.add', description: 'Add a user-configured external MCP server.',
    input: mcpSourceInput, risk: 'external', uiOnly: true, apply: mcp.add }));
  registry.register(command({ output: jsonOutput, id: 'integration.check', description: 'Check a configured external MCP server.',
    input: mcpSourceId, risk: 'external', approvalBinding: revisionBinding('1', 'integration.check', mcpSourceId, revision), apply: mcp.check }));
  registry.register(command({ output: jsonOutput, id: 'integration.grant', description: 'Set or revoke a permission on one advertised integration tool.',
    input: mcpGrantInput, risk: 'external', approvalBinding: revisionBinding('1', 'integration.grant', mcpGrantInput, revision), apply: mcp.grant }));
  const source = ({ id }: { id: string }) => mcp.list().find((item) => item.id === id);
  registry.register(command({ output: jsonOutput, id: 'integration.remove', description: 'Move a user-configured integration to Trash or disconnect a plugin-managed account.',
    input: mcpSourceId, risk: 'local-reversible', riskFor: (input) => source(input)?.pluginManaged ? 'destructive' : 'local-reversible', approvalBinding: revisionBinding('1', 'integration.remove', mcpSourceId, revision),
    apply: (input, caller) => {
      const current = source(input);
      if (!current) throw new CommandRefusal('INPUT', 'This integration is unavailable.');
      if (current.pluginManaged) { mcp.remove(input); return; }
      trash.move('integration', [input.id], caller);
      mcp.disconnectServer(input);
    } }));
  registry.register(command({ output: jsonOutput, id: 'integration.credential', description: 'Attach a vault credential reference to an integration.',
    input: mcpCredentialInput, risk: 'secret', uiOnly: true, apply: (input) => mcp.attachCredential(input) }));
}
