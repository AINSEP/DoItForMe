import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { pluginId } from '../../contracts/plugins.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { PluginPackages } from './packages.ts';

const input = z.strictObject({ id: pluginId, tool: z.string().max(64), arguments: z.record(z.string(), z.unknown()) });

export function buildInvokePluginTool({ packages, call }: { packages: PluginPackages; call: LocalPluginMcp }): ToolRegistration {
  return {
    descriptor: { id: 'invoke_plugin_tool', description: 'Invoke a read-only tool declared by an enabled bundled agent plugin. Read its skill for arguments.',
      readOnly: true, inputSchema: z.toJSONSchema(input) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input: raw, signal }) => {
      const { id, tool, arguments: args } = input.parse(raw);
      const { contributions, mcpServers, bundled, enabled } = packages.get({ id });
      const servers = mcpServers.filter(({ localEntry }) => localEntry);
      if (!bundled || !enabled || !contributions?.chatTools || !Object.hasOwn(contributions.chatTools, tool) || servers.length !== 1) {
        throw new ToolInputError({ message: 'This plugin tool is unavailable.' });
      }
      try { return await call({ id, server: servers[0]!.name, tool, args, signal }); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The plugin request failed.' }); }
    },
  };
}
