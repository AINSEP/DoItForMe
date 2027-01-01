import { ToolInputError, type SurfaceEmitter, type ToolRegistration } from '@jini-ai/core';
import type { CommandRegistry } from '@difm/commands';
import type { ExternalMcp } from '../../adapters/external-mcp.ts';
import { z } from 'zod';
import { revisionBinding, CommandRefusal, jsonResult } from '@difm/commands';
import { command, type CommandCaller, type DesktopRegistry } from '../commands.ts';
import { pluginTarget, resolvePluginId } from '@difm/contracts';
import type { PluginSecretRefs } from '../../core/ports.ts';
import type { VaultCredentialUse } from '@difm/contracts';
import { describeFailure, type ExtensionReporter } from '../../core/tool-failure.ts';
import type { LocalPluginMcp } from '../../adapters/plugins/local-mcp.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';
import type { PluginRecord } from '../../adapters/plugins/registry.ts';
import type { ActionRouter } from '../../adapters/action-modes/router.ts';
import type { ScopedControls } from '../../adapters/plugins/scoped-controls.ts';

const input = pluginTarget.extend({ tool: z.string().max(64), arguments: z.record(z.string(), z.unknown()).default({}) });

export type PluginToolCredentials = { pluginRefs: PluginSecretRefs; secrets: VaultCredentialUse };
type PluginCall = Omit<z.infer<typeof input>, keyof z.output<typeof pluginTarget>> & { id: string };
function resolveCall(packages: PluginPackages, { id, pluginId, name, ...request }: z.output<typeof input>): PluginCall {
  return { ...request, id: resolvePluginId({ id, pluginId, name }, packages.listRecords()) };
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
  if (!id) throw new CommandRefusal('INPUT', 'Connect the plugin API key before using this option.');
  const value = await secrets.resolve({ id }).catch((error: unknown) => { throw describeFailure(error, 'Could not unlock the plugin API key.'); });
  if (!value || pluginRefs.get(scope) !== id) throw new CommandRefusal('INPUT', 'Could not unlock the plugin API key.');
  return value;
}

type PluginToolPorts = { packages: PluginPackages; call: LocalPluginMcp; credentials: PluginToolCredentials; scoped: ScopedControls };

function isChatTool({ contributions }: PluginRecord, tool: string) {
  return Boolean(contributions?.chatTools && Object.hasOwn(contributions.chatTools, tool));
}

function catalogPluginReadFailure(error: unknown) {
  return error instanceof Error ? error.message : 'Could not call the plugin. Check that it is enabled and try again.';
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
    catch (error) {
      if (error instanceof CommandRefusal) throw error;
      throw new ToolInputError({ message: catalogPluginReadFailure(error) });
    }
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

export type PluginViewPlacement = (input: { input: unknown; runId: string; emit?: SurfaceEmitter }) => Promise<{ id: string } | undefined>;
type Placement = PluginViewPlacement;

async function placePluginView(result: unknown, params: { place?: Placement; report?: ExtensionReporter; runId: string; emit?: Parameters<Placement>[0]['emit'] }) {
  if (!result || typeof result !== 'object' || !('view' in result)) return result;
  const { view, ...data } = result;
  try {
    const placed = await params.place?.({ input: view, runId: params.runId, emit: params.emit });
    return placed ? { ...data, viewId: placed.id } : data;
  } catch (error) { params.report?.({ operation: 'extensions.view.place', error }); return { ...data, viewError: 'The result view could not be displayed.' }; }
}

type InstalledServers = Pick<ExternalMcp, 'catalog' | 'pluginServerId'>;

/** An installed plugin's tools run over its connected server, so they take the integration call's own cards. */
function installedServer({ packages, mcp }: { packages: PluginPackages; mcp: InstalledServers }, { id, tool }: PluginCall) {
  const plugin = packages.get({ id });
  if (plugin.bundled) return;
  const servers = plugin.enabled ? plugin.mcpServers.map(({ name }) => mcp.pluginServerId({ pluginId: id, server: name })) : [];
  const server = servers.find((source) => mcp.catalog({ id: source })?.tools.some(({ name }) => name === tool));
  if (!server) throw new ToolInputError({ message: 'This plugin tool is unavailable. Enable the plugin and connect its server, then check integration.listTools.' });
  return server;
}

function performPlugin<T>(router: ActionRouter | undefined, operation: string, { id }: PluginCall, caller: CommandCaller, run: () => Promise<T>) {
  return router ? router.perform({ mode: 'plugin', target: id, operation, caller }, run) : run();
}

export function registerPluginInvocationCommands(ports: PluginToolPorts & {
  mcp: InstalledServers; registry: DesktopRegistry & Pick<CommandRegistry<CommandCaller>, 'invoke'>; router?: ActionRouter; place?: Placement; canWrite: (runId: string) => boolean; requestCredential?: RequestCredential;
}) {
  const read = bindPluginToolRead(ports);
  const { riskFor, revision } = reviewMeteredReads(ports);
  ports.registry.register(command({ id: 'plugin.callRead',
    approvalCopy: { title: 'Read with this plugin?', summary: 'Looks something up with the plugin. A paid option can charge your account with its provider.', actionVerb: 'Allow' },
    description: 'Call a tool of an enabled plugin: a declared read-only tool of a bundled plugin, or any tool of an installed plugin\'s connected server.\nUse when: reading data from an enabled plugin using a tool listed in its skill, or calling an installed plugin\'s tool.\nDon\'t use when: applying a stateful/write plugin control (use plugin.control) or choosing whether to use a plugin vs browser (use action.route).\nArguments: `id` (alias `pluginId`) or `name` identifying the plugin, `tool` (exact tool name, max 64 chars), and `arguments` object matching that plugin skill\'s schema (omit for a tool that takes no arguments).\nReturns: JSON result from the plugin tool, plus `viewId` (or `viewError`) if a scoped-control plugin returned an inline view.\nSide effects: an installed plugin\'s tool behaves like integration.call (deleting, spending, sending and posting ask the owner). A bundled tool is read-only locally; in interactive chat may prompt with an in-chat credential card if a metered option lacks a saved key, and metered reads require approval.\nFails when: CommandRefusal(\'INPUT\') if outside an active chat or a required plugin API key is missing/locked; ToolInputError if the plugin/tool is disabled, not connected, not a declared tool, or no credential was saved; CommandApprovalError if metered approval is declined/cancelled; CommandRefusal(\'CHANGED\') if plugin digest or credential changed.\nKeywords: call plugin read tool, query plugin, run plugin lookup. Example requests: "run the read tool on my enabled Gmail plugin"; "query this bundled plugin for current status".',
    input, output: z.json(), risk: 'read', background: true, riskFor,
    approval: (raw) => ({ title: 'Read with this plugin?', detail: 'A paid option can charge your provider account.',
      confirmLabel: 'Allow', revision: revision(raw) }),
    approvalBinding: revisionBinding('1', 'plugin.callRead', input, revision), apply: async (raw, caller) => {
      const request = resolveCall(ports.packages, raw);
      if (!caller.tool || !caller.chatScope?.libraryChatId) throw new CommandRefusal('INPUT', 'This action requires an active chat.');
      const { context, options } = caller.tool;
      const server = installedServer(ports, request);
      if (server) return jsonResult(await ports.registry.invoke('integration.call', { id: server, tool: request.tool, arguments: request.arguments }, caller));
      const result = await performPlugin(ports.router, 'plugin.callRead', request, caller, async () => {
        if (!backgroundRun(caller.chatScope!)) await ensureCredential(ports, request, caller.tool!, ports.requestCredential);
        return read(request, context.signal);
      });
      if (!ports.packages.get(request).contributions?.scopedControls) return jsonResult(result);
      return jsonResult(await placePluginView(result, { place: ports.place, report: ports.packages.report, runId: context.run.id, emit: options?.emitSurface }));
    } }));
  ports.registry.register(command({ id: 'plugin.control', approvalCopy: { title: 'Let this plugin act?', summary: 'Runs an action that can change something in the connected service.', actionVerb: 'Allow' }, input, output: z.json(), risk: 'external', handlesApproval: true, background: true,
    description: 'Apply a stateful action on an enabled plugin: a declared control of a bundled plugin, or a tool of an installed plugin\'s connected server.\nUse when: executing a write/control action declared by a plugin (read its skill first; check live state if outcome is uncertain).\nDon\'t use when: calling a read-only plugin lookup (use plugin.callRead) or choosing an action mode (use action.route).\nArguments: `id` (alias `pluginId`) or `name` identifying the plugin, `tool` (exact declared control name, max 64 chars), and `arguments` object matching the plugin skill (omit for a tool that takes no arguments).\nReturns: JSON result from the plugin control, plus `viewId` (or `viewError`) if a view was placed.\nSide effects: performs the plugin\'s external/stateful control action (external risk; an installed plugin\'s tool asks before deleting, spending, sending or posting; a bundled control asks for protected actions; scripts and scenes ask the first time in chat and on each background run).\nFails when: CommandRefusal(\'INPUT\') if outside an active chat or arguments fail validation; ToolInputError or approval errors if the plugin control is unavailable, declined, or fails; CommandRefusal(\'BUSY\') during undo.\nKeywords: run plugin action, control plugin, execute plugin write. Example requests: "use the plugin control to toggle that setting"; "apply this action through the enabled plugin".',
    apply: async (raw, caller) => {
      const request = resolveCall(ports.packages, raw);
      if (!caller.tool || !caller.chatScope?.libraryChatId) throw new CommandRefusal('INPUT', 'This action requires an active chat.');
      const { context, options } = caller.tool;
      const { run, signal } = context;
      const server = installedServer(ports, request);
      if (server) return jsonResult(await ports.registry.invoke('integration.call', { id: server, tool: request.tool, arguments: request.arguments }, caller));
      const result = await performPlugin(ports.router, 'plugin.control', request, caller, () =>
        ports.scoped.control({ ...request, canWrite: () => ports.canWrite(run.id), reviewEveryCall: backgroundRun(caller.chatScope!) }, {
          run, signal, onApprovalStateChange: options?.onApprovalStateChange,
        }));
      return jsonResult(await placePluginView(result, { place: ports.place, report: ports.packages.report, runId: run.id, emit: options?.emitSurface }));
    } }));
}

function reviewMeteredReads({ packages, credentials }: PluginToolPorts) {
  const targetFor = ({ id, tool, arguments: args }: PluginCall) => credentialTarget({ plugin: packages.get({ id }), tool, args });
  return {
    riskFor: (request: z.output<typeof input>, caller: CommandCaller) =>
      caller.chatScope && targetFor(resolveCall(packages, request)) ? 'external' as const : 'read' as const,
    revision: (raw: z.output<typeof input>) => {
      const request = resolveCall(packages, raw);
      const target = targetFor(request);
      if (!target) throw new Error('The reviewed plugin credential is unavailable.');
      return JSON.stringify([packages.get(request).digest, credentials.pluginRefs.get(target)]);
    },
  };
}

function backgroundRun(scope: NonNullable<CommandCaller['chatScope']>) {
  return Boolean(scope.scheduled || scope.channelMessage || scope.phone);
}
