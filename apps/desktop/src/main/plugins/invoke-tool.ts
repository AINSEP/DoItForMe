import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { jsonResult } from '../commands/legacy.ts';
import { command, type DesktopRegistry } from '../commands/service.ts';
import { pluginId } from '../../contracts/plugins.ts';
import type { PluginSecretRefs } from '../secret-refs.ts';
import type { DesktopSecrets } from '../secrets.ts';
import type { bindViewPlacement } from '../views/tools.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginRecord } from './registry.ts';
import type { ScopedControls } from './scoped-controls.ts';

const input = z.strictObject({ id: pluginId, tool: z.string().max(64), arguments: z.record(z.string(), z.unknown()) });

export type PluginToolCredentials = { pluginRefs: PluginSecretRefs; secrets: Pick<DesktopSecrets, 'resolve'> };

async function resolveCredential({ plugin, tool, args, ...credentials }: PluginToolCredentials & {
  plugin: PluginRecord; tool: string; args: Record<string, unknown>;
}) {
  const bindings = plugin.contributions?.chatToolCredentials;
  const binding = bindings && Object.hasOwn(bindings, tool) ? bindings[tool] : undefined;
  if (!binding || args[binding.argument] !== binding.value) return;
  return requirePluginCredential({ ...credentials, pluginId: plugin.id, target: binding.target });
}

export async function requirePluginCredential({ pluginId, target, pluginRefs, secrets }: PluginToolCredentials & { pluginId: string; target: string }) {
  const scope = { pluginId, target };
  const id = pluginRefs.get(scope);
  if (!id) throw new Error('Connect the plugin API key before using this option.');
  const value = await secrets.resolve({ id }).catch(() => undefined);
  if (!value || pluginRefs.get(scope) !== id) throw new Error('Could not unlock the plugin API key.');
  return value;
}

type PluginToolPorts = { packages: PluginPackages; call: LocalPluginMcp; credentials: PluginToolCredentials; scoped: ScopedControls };

function isChatTool({ contributions }: PluginRecord, tool: string) {
  return Boolean(contributions?.chatTools && Object.hasOwn(contributions.chatTools, tool) && tool !== contributions.speechToText?.tool);
}

export function bindPluginToolRead({ packages, call, credentials, scoped }: PluginToolPorts) {
  return async (raw: z.input<typeof input>, signal: AbortSignal) => {
    const { id, tool, arguments: args } = input.parse(raw);
    const plugin = packages.get({ id });
    const { mcpServers, bundled, enabled } = plugin;
    const servers = mcpServers.filter(({ localEntry }) => localEntry);
    if (!bundled || !enabled || !isChatTool(plugin, tool) || servers.length !== 1) {
      throw new ToolInputError({ message: 'This plugin tool is unavailable.' });
    }
    try {
      if (plugin.contributions?.scopedControls) return await scoped.read(id, tool, args, signal);
      const credential = await resolveCredential({ plugin, tool, args, ...credentials });
      return await call({ id, server: servers[0]!.name, tool, args, signal, credential, expectedRoot: plugin.root });
    }
    catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The plugin request failed.' }); }
  };
}

type Placement = ReturnType<typeof bindViewPlacement>;

async function placePluginView(result: unknown, params: { place?: Placement; runId: string; emit?: Parameters<Placement>[0]['emit'] }) {
  if (!result || typeof result !== 'object' || !('view' in result)) return result;
  const { view, ...data } = result;
  try {
    const placed = await params.place?.({ input: view, runId: params.runId, emit: params.emit });
    return placed ? { ...data, viewId: placed.id } : data;
  } catch { return { ...data, viewError: 'The result view could not be displayed.' }; }
}

export function registerPluginInvocationCommands(ports: PluginToolPorts & {
  registry: DesktopRegistry; place?: Placement; canWrite: (runId: string) => boolean;
}) {
  const read = bindPluginToolRead(ports);
  ports.registry.register(command({ id: 'plugin.callRead',
    description: 'Invoke a read-only tool declared by an enabled bundled plugin. Read its skill for arguments.',
    input, output: z.json(), risk: 'read', apply: async (request, caller) => {
      if (!caller.tool || !caller.chatScope?.libraryChatId) throw new Error('This action requires an active chat.');
      const { context, options } = caller.tool;
      const result = await read(request, context.signal);
      if (!ports.packages.get(request).contributions?.scopedControls) return jsonResult(result);
      return jsonResult(await placePluginView(result, { place: ports.place, runId: context.run.id, emit: options?.emitSurface }));
    } }));
  ports.registry.register(command({ id: 'plugin.control', input, output: z.json(), risk: 'external', handlesApproval: true,
    description: 'Apply a declared plugin control with a current grant and first-use owner approval for the target. Check live state if the outcome is unknown.',
    apply: async (request, caller) => {
      if (!caller.tool || !caller.chatScope?.libraryChatId) throw new Error('This action requires an active chat.');
      const { context, options } = caller.tool;
      const { run, signal } = context;
      const result = await ports.scoped.control({ ...request, canWrite: () => ports.canWrite(run.id) }, {
        run, signal, onApprovalStateChange: options?.onApprovalStateChange,
      });
      return jsonResult(await placePluginView(result, { place: ports.place, runId: run.id, emit: options?.emitSurface }));
    } }));
}
