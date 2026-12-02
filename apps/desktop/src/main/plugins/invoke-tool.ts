import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { pluginId } from '../../contracts/plugins.ts';
import type { PluginSecretRefs } from '../secret-refs.ts';
import type { DesktopSecrets } from '../secrets.ts';
import type { bindViewPlacement } from '../views/tools.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginRecord } from './registry.ts';
import type { ScopedControls } from './scoped-controls.ts';

const input = z.strictObject({ id: pluginId, tool: z.string().max(64), arguments: z.record(z.string(), z.unknown()) });

type Credentials = { pluginRefs: PluginSecretRefs; secrets: Pick<DesktopSecrets, 'resolve'> };

async function resolveCredential({ plugin, tool, args, pluginRefs, secrets }: Credentials & {
  plugin: PluginRecord; tool: string; args: Record<string, unknown>;
}) {
  const bindings = plugin.contributions?.chatToolCredentials;
  const binding = bindings && Object.hasOwn(bindings, tool) ? bindings[tool] : undefined;
  if (!binding || args[binding.argument] !== binding.value) return;
  const scope = { pluginId: plugin.id, target: binding.target };
  const id = pluginRefs.get(scope);
  if (!id) throw new Error('Connect the plugin API key before using this option.');
  const value = await secrets.resolve({ id }).catch(() => undefined);
  if (!value || pluginRefs.get(scope) !== id) throw new Error('Could not unlock the plugin API key.');
  return value;
}

type PluginToolPorts = { packages: PluginPackages; call: LocalPluginMcp; credentials: Credentials; scoped: ScopedControls };

export function bindPluginToolRead({ packages, call, credentials, scoped }: PluginToolPorts) {
  return async (raw: z.input<typeof input>, signal: AbortSignal) => {
    const { id, tool, arguments: args } = input.parse(raw);
    const plugin = packages.get({ id });
    const { contributions, mcpServers, bundled, enabled } = plugin;
    const servers = mcpServers.filter(({ localEntry }) => localEntry);
    if (!bundled || !enabled || !contributions?.chatTools || !Object.hasOwn(contributions.chatTools, tool) || servers.length !== 1) {
      throw new ToolInputError({ message: 'This plugin tool is unavailable.' });
    }
    try {
      if (contributions.scopedControls) return await scoped.read(id, tool, args, signal);
      const credential = await resolveCredential({ plugin, tool, args, ...credentials });
      return await call({ id, server: servers[0]!.name, tool, args, signal, credential, expectedRoot: plugin.root });
    }
    catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The plugin request failed.' }); }
  };
}

type Placement = ReturnType<typeof bindViewPlacement>;
const policy: ToolRegistration['policy'] = { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' };

async function placePluginView(result: unknown, params: { place?: Placement; runId: string; emit?: Parameters<Placement>[0]['emit'] }) {
  if (!result || typeof result !== 'object' || !('view' in result)) return result;
  const { view, ...data } = result;
  try {
    const placed = await params.place?.({ input: view, runId: params.runId, emit: params.emit });
    return placed ? { ...data, viewId: placed.id } : data;
  } catch { return { ...data, viewError: 'The result view could not be displayed.' }; }
}

export function buildPluginInvocationTools(ports: PluginToolPorts & { place?: Placement; canWrite: (runId: string) => boolean }): ToolRegistration[] {
  const read = bindPluginToolRead(ports);
  return [{
    descriptor: { id: 'invoke_plugin_tool', description: 'Invoke a read-only tool declared by an enabled bundled agent plugin. Read its skill for arguments.',
      readOnly: true, inputSchema: z.toJSONSchema(input) },
    policy,
    handler: async ({ input: raw, signal, run }, options) => {
      const request = input.parse(raw);
      const result = await read(request, signal);
      return ports.packages.get(request).contributions?.scopedControls
        ? placePluginView(result, { place: ports.place, runId: run.id, emit: options?.emitSurface }) : result;
    },
  }, {
    descriptor: { id: 'control_plugin_tool', readOnly: false, sideEffects: 'mutates-durable-state', inputSchema: z.toJSONSchema(input),
      description: 'Apply an explicitly requested control declared by an enabled bundled agent plugin. Read its skill for arguments. A matching scope grant is required every time and the first use of each target requires owner confirmation. Treat an unknown outcome as possibly applied and do not retry automatically.' },
    policy,
    handler: async ({ input: raw, signal, run }, options) => {
      try {
        const result = await ports.scoped.control({ ...input.parse(raw), canWrite: () => ports.canWrite(run.id) }, {
          signal, onApprovalStateChange: options?.onApprovalStateChange,
        });
        return placePluginView(result, { place: ports.place, runId: run.id, emit: options?.emitSurface });
      } catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The plugin control failed.' }); }
    },
  }];
}
