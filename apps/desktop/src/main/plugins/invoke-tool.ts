import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { pluginId } from '../../contracts/plugins.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { PluginPackages } from './packages.ts';

const input = z.strictObject({ id: pluginId, tool: z.string().max(64), arguments: z.record(z.string(), z.unknown()) });

type PluginToolPorts = { packages: PluginPackages; call: LocalPluginMcp };

export function requirePluginReadTool(packages: PluginPackages, id: string, tool: string) {
  const { contributions, mcpServers, bundled, enabled } = packages.get({ id });
  const servers = mcpServers.filter(({ localEntry }) => localEntry);
  if (!bundled || !enabled || !contributions?.chatTools || !Object.hasOwn(contributions.chatTools, tool) || servers.length !== 1) {
    throw new ToolInputError({ message: 'This plugin tool is unavailable.' });
  }
  return servers[0]!.name;
}

export function bindPluginToolRead({ packages, call }: PluginToolPorts) {
  return async (raw: z.input<typeof input>, signal: AbortSignal) => {
    const { id, tool, arguments: args } = input.parse(raw);
    const server = requirePluginReadTool(packages, id, tool);
    try { return await call({ id, server, tool, args, signal }); }
    catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The plugin request failed.' }); }
  };
}

export function buildInvokePluginTool(ports: PluginToolPorts): ToolRegistration {
  const read = bindPluginToolRead(ports);
  return {
    descriptor: { id: 'invoke_plugin_tool', description: 'Invoke a read-only tool declared by an enabled bundled agent plugin. Read its skill for arguments.',
      readOnly: true, inputSchema: z.toJSONSchema(input) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input: raw, signal }) => read(input.parse(raw), signal),
  };
}
