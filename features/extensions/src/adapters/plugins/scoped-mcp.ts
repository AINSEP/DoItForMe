import { createAgentPluginLayout, createAgentPluginLifecycle, createPluginStdioCaller, type PluginStdioPorts } from '@jini-ai/agent-plugins/lifecycle';
import { createNodeAgentPluginEffects } from '@jini-ai/node-adapters/agent-plugins';
import { writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { readBootIdentity, withFileLock } from '@jini-ai/platform/fs/file-lock';
import type { McpSessionPort } from '@jini-ai/mcp/federation';
import type { PluginPackages } from './packages.ts';

export type ScopedCall = {
  id: string; server: string; tool: string; args: Record<string, unknown>; env: Readonly<Record<string, string>>; signal: AbortSignal;
  maxResultBytes?: number; maxResultChars?: number;
};
type Running = { id: string; digest: string; controller: AbortController };
type Open = (input: { id: string; label: string; tool: string; maxResultBytes?: number; launch: Parameters<PluginStdioPorts['open']>[0]['launch'] }) => Promise<McpSessionPort>;
type Ports = { packages: PluginPackages; open: Open; launchEnv: Readonly<Record<string, string>> };
type Result = { isError?: boolean; structuredContent?: unknown };
const unbound = async (): Promise<never> => { throw new Error('This plugin operation is unavailable in Do It For Me.'); };

function containment(root: string) {
  return createAgentPluginLifecycle({
    ...createNodeAgentPluginEffects({ withFileLock, writeJsonFileAtomicAsync, readBootIdentity }),
    layout: createAgentPluginLayout({ root }), productName: 'Do It For Me', extensionNamespace: 'difm', bundledArchiveMagic: 'DIFMPKG1\n',
    seededEnabledPluginIds: new Set(), retiredBundledPlugins: new Map(), deliveryMode: 'pointer', formatPluginToolPointer: () => '',
    fetch: unbound, outboundGuard: { assertAllowed: unbound },
    mcpProvisioning: { provision: unbound, setEnabled: unbound, remove: unbound, notifyRosterChanged: unbound },
  });
}

function usablePlugin(packages: PluginPackages, { id, server }: { id: string; server: string }) {
  const plugin = packages.get({ id });
  const entry = plugin.mcpServers.find(({ name }) => name === server)?.localEntry;
  if (!plugin.enabled || !plugin.bundled || !entry) throw new Error('Enable the plugin to use this tool.');
  return { plugin, entry, digest: plugin.digest ?? '' };
}

/** One child per call: the credential and any write approval live in that child's environment alone. */
function caller({ packages, open, launchEnv }: Ports, input: ScopedCall) {
  const { plugin, entry, digest } = usablePlugin(packages, input);
  return { digest, stdio: createPluginStdioCaller({
    resolveRevision: async ({ scope }) => {
      const current = packages.find({ id: input.id });
      if (!current?.enabled || (current.digest ?? '') !== digest) return null;
      return { pluginId: scope.pluginId, archiveDigest: scope.archiveDigest, packageRoot: current.root, entries: { [input.server]: entry } };
    },
    assertContained: (request) => containment(request.packageRoot).assertContainedOnDisk(request),
    credentialEnv: async () => input.env,
    open: ({ launch }) => open({ id: input.id, label: plugin.name, tool: input.tool, maxResultBytes: input.maxResultBytes, launch }),
    runtime: { command: process.execPath, launchEnv },
  }) };
}

async function run(ports: Ports, input: ScopedCall, signal: AbortSignal) {
  const { digest, stdio } = caller(ports, input);
  const scope = { workspaceId: 'difm', pluginId: input.id, archiveDigest: digest, server: input.server, tool: input.tool };
  const grant = stdio.issueCredentialGrant({ scope, credentialRef: input.id });
  const result = await stdio.call({ ...scope, arguments: input.args, signal }, { grant }) as Result;
  if (result.isError) throw new Error('The plugin could not complete this request.');
  if (JSON.stringify(result.structuredContent ?? null).length > (input.maxResultChars ?? 64_000)) throw new Error('The plugin response is too large.');
  return result.structuredContent;
}

export function bindScopedPluginCalls(ports: Ports) {
  const running = new Set<Running>();
  const stop = (stale: (entry: Running) => boolean) => { for (const entry of running) if (stale(entry)) entry.controller.abort(); };
  return {
    async call(input: ScopedCall) {
      const entry = { id: input.id, digest: usablePlugin(ports.packages, input).digest, controller: new AbortController() };
      running.add(entry);
      try { return await run(ports, input, AbortSignal.any([input.signal, entry.controller.signal])); }
      finally { running.delete(entry); }
    },
    /** Turning a plugin off or updating it ends the processes that already hold its credential. */
    refresh: () => stop(({ id, digest }) => {
      const current = ports.packages.find({ id });
      return !current?.enabled || (current.digest ?? '') !== digest;
    }),
    close: () => stop(() => true),
  };
}
