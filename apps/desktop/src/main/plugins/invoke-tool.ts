import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { pluginId } from '../../contracts/plugins.ts';
import type { PluginSecretRefs } from '../secret-refs.ts';
import type { DesktopSecrets } from '../secrets.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginRecord } from './registry.ts';

const input = z.strictObject({ id: pluginId, tool: z.string().max(64), arguments: z.record(z.string(), z.unknown()) });

type Credentials = { pluginRefs: PluginSecretRefs; secrets: Pick<DesktopSecrets, 'resolve'> };
type PluginCall = z.infer<typeof input>;

export function requirePluginReadTool(packages: PluginPackages, id: string, tool: string) {
  const { contributions, mcpServers, bundled, enabled } = packages.get({ id });
  const servers = mcpServers.filter(({ localEntry }) => localEntry);
  if (!bundled || !enabled || !contributions?.chatTools || !Object.hasOwn(contributions.chatTools, tool) || servers.length !== 1) {
    throw new ToolInputError({ message: 'This plugin tool is unavailable.' });
  }
  return servers[0]!.name;
}

function credentialTarget({ plugin, tool, args }: { plugin: PluginRecord; tool: string; args: Record<string, unknown> }) {
  const bindings = plugin.contributions?.chatToolCredentials;
  const binding = bindings && Object.hasOwn(bindings, tool) ? bindings[tool] : undefined;
  if (binding && args[binding.argument] === binding.value) return { pluginId: plugin.id, target: binding.target };
}

async function resolveCredential({ plugin, tool, args, pluginRefs, secrets }: Credentials & Parameters<typeof credentialTarget>[0]) {
  const scope = credentialTarget({ plugin, tool, args });
  if (!scope) return;
  const id = pluginRefs.get(scope);
  if (!id) throw new Error('Connect the plugin API key before using this option.');
  const value = await secrets.resolve({ id }).catch(() => undefined);
  if (!value || pluginRefs.get(scope) !== id) throw new Error('Could not unlock the plugin API key.');
  return value;
}

type PluginToolPorts = { packages: PluginPackages; call: LocalPluginMcp; credentials: Credentials };

export function bindPluginToolRead({ packages, call, credentials }: PluginToolPorts) {
  return async (raw: z.input<typeof input>, signal: AbortSignal) => {
    const { id, tool, arguments: args } = input.parse(raw);
    const plugin = packages.get({ id });
    const { contributions, mcpServers, bundled, enabled } = plugin;
    const servers = mcpServers.filter(({ localEntry }) => localEntry);
    if (!bundled || !enabled || !contributions?.chatTools || !Object.hasOwn(contributions.chatTools, tool) || servers.length !== 1) {
      throw new ToolInputError({ message: 'This plugin tool is unavailable.' });
    }
    try {
      const credential = await resolveCredential({ plugin, tool, args, ...credentials });
      return await call({ id, server: servers[0]!.name, tool, args, signal, credential, expectedRoot: plugin.root });
    }
    catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The plugin request failed.' }); }
  };
}

function missingCredential({ packages, credentials }: PluginToolPorts, { id, tool, arguments: args }: PluginCall) {
  requirePluginReadTool(packages, id, tool);
  const plugin = packages.get({ id });
  const scope = credentialTarget({ plugin, tool, args });
  if (scope && !credentials.pluginRefs.get(scope)) return scope;
}

export function buildInvokePluginTool(ports: PluginToolPorts, requestCredential?: ToolRegistration['handler']): ToolRegistration {
  const read = bindPluginToolRead(ports);
  return {
    descriptor: { id: 'invoke_plugin_tool', description: 'Invoke a read-only tool declared by an enabled bundled agent plugin. Read its skill for arguments.',
      readOnly: true, inputSchema: z.toJSONSchema(input) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async (context, options) => {
      const call = input.parse(context.input);
      const scope = requestCredential && options?.emitSurface && missingCredential(ports, call);
      if (scope) {
        await requestCredential({ ...context, input: scope }, options);
        if (!ports.credentials.pluginRefs.get(scope)) throw new ToolInputError({ message: 'No plugin credential was saved.' });
      }
      return read(call, context.signal);
    },
  };
}
