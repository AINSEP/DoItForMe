import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { jsonResult } from '../commands/output.ts';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { pluginTarget, resolvePluginId } from '../../features/first-call/contracts/index.ts';
import type { PluginSecretRefs } from '../composition/bridges/vault-ports.ts';
import type { VaultCredentialUse } from '@difm/contracts';
import type { bindViewPlacement } from '../views/tools.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginRecord } from './registry.ts';
import type { ActionRouter } from '../action-modes/router.ts';
import type { ScopedControls } from './scoped-controls.ts';

const input = pluginTarget.extend({ tool: z.string().max(64), arguments: z.record(z.string(), z.unknown()) });

export type PluginToolCredentials = { pluginRefs: PluginSecretRefs; secrets: VaultCredentialUse };
type PluginCall = Omit<z.infer<typeof input>, 'id' | 'name'> & { id: string };
function resolveCall(packages: PluginPackages, { id, name, ...request }: z.output<typeof input>): PluginCall {
  return { ...request, id: resolvePluginId({ id, name }, packages.listRecords()) };
}
type RequestCredential = ToolRegistration['handler'];

function credentialTarget({ plugin, tool, args }: { plugin: PluginRecord; tool: string; args: Record<string, unknown> }) {
  const bindings = plugin.contributions?.chatToolCredentials;
  const binding = bindings && Object.hasOwn(bindings, tool) ? bindings[tool] : undefined;
  if (binding && args[binding.argument] === binding.value) return { pluginId: plugin.id, target: binding.target };
}

async function resolveCredential({ plugin, tool, args, ...credentials }: PluginToolCredentials & Parameters<typeof credentialTarget>[0]) {
  const scope = credentialTarget({ plugin, tool, args });
  if (!scope) return;
  return requirePluginCredential({ ...credentials, ...scope });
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
    const { id, tool, arguments: args } = resolveCall(packages, input.parse(raw));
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

export function requirePluginReadTool(packages: PluginPackages, id: string, tool: string) {
  const plugin = packages.get({ id });
  const servers = plugin.mcpServers.filter(({ localEntry }) => localEntry);
  if (!plugin.bundled || !plugin.enabled || !isChatTool(plugin, tool) || servers.length !== 1) {
    throw new ToolInputError({ message: 'This plugin tool is unavailable.' });
  }
  return servers[0]!.name;
}

function missingCredential({ packages, credentials }: PluginToolPorts, { id, tool, arguments: args }: PluginCall) {
  requirePluginReadTool(packages, id, tool);
  const scope = credentialTarget({ plugin: packages.get({ id }), tool, args });
  if (scope && !credentials.pluginRefs.get(scope)) return scope;
}

/** Opens the in-chat credential card when a declared plugin option needs a key that is not saved yet. */
async function ensureCredential(ports: PluginToolPorts, request: PluginCall, tool: NonNullable<CommandCaller['tool']>, requestCredential?: RequestCredential) {
  const scope = requestCredential && tool.options?.emitSurface && missingCredential(ports, request);
  if (!scope) return;
  await requestCredential({ ...tool.context, input: scope }, tool.options);
  if (!ports.credentials.pluginRefs.get(scope)) throw new ToolInputError({ message: 'No plugin credential was saved.' });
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

function performPlugin<T>(router: ActionRouter | undefined, operation: string, { id }: PluginCall, caller: CommandCaller, run: () => Promise<T>) {
  return router ? router.perform({ mode: 'plugin', target: id, operation, caller }, run) : run();
}

export function registerPluginInvocationCommands(ports: PluginToolPorts & {
  registry: DesktopRegistry; router?: ActionRouter; place?: Placement; canWrite: (runId: string) => boolean; requestCredential?: RequestCredential;
}) {
  const read = bindPluginToolRead(ports);
  ports.registry.register(command({ id: 'plugin.callRead',
    description: 'Invoke a read-only tool declared by an enabled bundled plugin. Read its skill for arguments.',
    input, output: z.json(), risk: 'read', background: true, ...reviewMeteredReads(ports), apply: async (raw, caller) => {
      const request = resolveCall(ports.packages, raw);
      if (!caller.tool || !caller.chatScope?.libraryChatId) throw new Error('This action requires an active chat.');
      const { context, options } = caller.tool;
      const result = await performPlugin(ports.router, 'plugin.callRead', request, caller, async () => {
        if (!backgroundRun(caller.chatScope!)) await ensureCredential(ports, request, caller.tool!, ports.requestCredential);
        return read(request, context.signal);
      });
      if (!ports.packages.get(request).contributions?.scopedControls) return jsonResult(result);
      return jsonResult(await placePluginView(result, { place: ports.place, runId: context.run.id, emit: options?.emitSurface }));
    } }));
  ports.registry.register(command({ id: 'plugin.control', input, output: z.json(), risk: 'external', handlesApproval: true, background: true,
    description: 'Apply a declared plugin control with a current grant. Background controls require owner approval every time. Check live state if the outcome is unknown.',
    apply: async (raw, caller) => {
      const request = resolveCall(ports.packages, raw);
      if (!caller.tool || !caller.chatScope?.libraryChatId) throw new Error('This action requires an active chat.');
      const { context, options } = caller.tool;
      const { run, signal } = context;
      const result = await performPlugin(ports.router, 'plugin.control', request, caller, () =>
        ports.scoped.control({ ...request, canWrite: () => ports.canWrite(run.id), reviewEveryCall: backgroundRun(caller.chatScope!) }, {
          run, signal, onApprovalStateChange: options?.onApprovalStateChange,
        }));
      return jsonResult(await placePluginView(result, { place: ports.place, runId: run.id, emit: options?.emitSurface }));
    } }));
}

function reviewMeteredReads({ packages, credentials }: PluginToolPorts) {
  const targetFor = ({ id, tool, arguments: args }: PluginCall) => credentialTarget({ plugin: packages.get({ id }), tool, args });
  return {
    riskFor: (request: z.output<typeof input>, caller: CommandCaller) =>
      caller.chatScope && backgroundRun(caller.chatScope) && targetFor(resolveCall(packages, request)) ? 'external' as const : 'read' as const,
    revision: (raw: z.output<typeof input>) => {
      const request = resolveCall(packages, raw);
      const target = targetFor(request);
      return target ? JSON.stringify([packages.get(request).digest, credentials.pluginRefs.get(target)]) : '';
    },
  };
}

function backgroundRun(scope: NonNullable<CommandCaller['chatScope']>) {
  return Boolean(scope.scheduled || scope.channelMessage || scope.phone);
}
