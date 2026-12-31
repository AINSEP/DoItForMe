import { createHash } from 'node:crypto';
import path from 'node:path';
import { defaultFederationMessages, type McpSessionPort } from '@jini-ai/mcp/federation';
import { createDefaultConnect, IDENTITY_STDIO_LAUNCH_RESOLVER } from '@jini-ai/mcp/federation/stdio';
import { z } from 'zod';
import { mcpLimits } from '../../core/mcp-limits.ts';
import { stdioConnectTimeoutMs } from '../external-mcp-connection.ts';
import { mcpLogger } from '../external-mcp-credentials.ts';
import type { PluginPackages } from './packages.ts';
import { idleSession } from './idle-session.ts';
import { bindScopedPluginCalls } from './scoped-mcp.ts';
import type { PluginRecord } from './registry.ts';

// Local channels also start a child process before the first inspection can answer.
const localLimits = { ...mcpLimits, connectTimeoutMs: stdioConnectTimeoutMs };
const resultText = z.array(z.object({ type: z.literal('text'), text: z.string().max(300) })).length(1);
type Call = { id: string; server: string; tool: string; args: Record<string, unknown>; signal: AbortSignal; maxResultChars?: number; maxResultBytes?: number; callTimeoutMs?: number };
type Output = { directory: string; inputMime?: string };
/** `env` holds the secrets of a server that reads them from its environment instead of its arguments. */
type LaunchOptions = { credential?: string; endpoint?: string; expectedRoot?: string; beforeCall?: () => void; output?: Output; env?: Readonly<Record<string, string>> };
type HeldSession = { digest: string | undefined; lease: ReturnType<typeof idleSession> };
type Launch = { plugin: PluginRecord; entry: string; id: string; tool: string; credential?: string; endpoint?: string; output?: Output; env?: Readonly<Record<string, string>>; maxResultBytes: number; callTimeoutMs: number };

function pluginEnvironment({ credential, endpoint, output, env }: LaunchOptions): Record<string, string> {
  return { ...env, ...(credential ? { DIFM_PLUGIN_API_KEY: credential } : {}), ...(endpoint ? { DIFM_PLUGIN_ENDPOINT: endpoint } : {}),
    ...(output ? { DIFM_PLUGIN_OUTPUT_DIR: output.directory, ...(output.inputMime ? { DIFM_PLUGIN_INPUT_MIME: output.inputMime } : {}) } : {}) };
}

async function callLocalTool({ session, tool, args, signal, maxResultChars = 64_000, secretEnv }: Omit<Call, 'id' | 'server'> & {
  session: McpSessionPort; secretEnv: boolean;
}) {
  signal.throwIfAborted();
  const result = await session.callTool({ name: tool, arguments: args }, { signal });
  if (result.isError) {
    const error = resultText.safeParse(result.content);
    const message = error.success ? error.data[0]?.text : undefined;
    throw new Error(message && !args['credential'] && !secretEnv ? message : 'The plugin could not complete this request.');
  }
  if (JSON.stringify(result.structuredContent ?? null).length > maxResultChars) throw new Error('The plugin response is too large.');
  return result.structuredContent;
}

function bindHeldSessions(launch: (input: Launch) => Promise<McpSessionPort>) {
  const held = new WeakMap<AbortSignal, HeldSession>();
  const live = new Set<ReturnType<typeof idleSession>>();
  const acquire = (signal: AbortSignal, input: Launch) => {
    signal.throwIfAborted();
    const existing = held.get(signal);
    if (existing && existing.digest === input.plugin.digest) return existing.lease;
    void existing?.lease.close();
    const abort = () => { void lease.close(); };
    const lease = idleSession(launch(input), () => {
      live.delete(lease);
      if (held.get(signal)?.lease === lease) held.delete(signal);
      signal.removeEventListener('abort', abort);
    });
    live.add(lease);
    held.set(signal, { digest: input.plugin.digest, lease });
    signal.addEventListener('abort', abort, { once: true });
    return lease;
  };
  return { acquire, close: () => Promise.all([...live].map((lease) => lease.close())) };
}

function bindIdleSessions(launch: (input: Launch) => Promise<McpSessionPort>, packages: PluginPackages) {
  const idle = new Map<string, { lease: ReturnType<typeof idleSession>; plugin: PluginRecord }>();
  return {
    acquire(input: Launch) {
      const key = createHash('sha256').update(JSON.stringify([input.id, input.entry, input.plugin.digest, input.tool,
        input.endpoint, input.credential, input.env, input.callTimeoutMs, input.maxResultBytes])).digest('hex');
      let session = idle.get(key);
      if (!session) {
        const lease = idleSession(launch(input), () => idle.delete(key));
        session = { lease, plugin: input.plugin };
        idle.set(key, session);
        if (idle.size > 64) void [...idle.values()].find(({ lease: candidate }) => candidate !== lease && candidate.idle())?.lease.close();
      }
      return session.lease;
    },
    refresh() {
      for (const { plugin, lease } of idle.values()) {
        const current = packages.find({ id: plugin.id });
        if (!current?.enabled || current.digest !== plugin.digest) void lease.close();
      }
    },
    close: () => Promise.all([...idle.values()].map(({ lease }) => lease.close())),
  };
}

function localEntry({ packages, id, server, expectedRoot }: Pick<Call, 'id' | 'server'> & {
  packages: PluginPackages; expectedRoot?: string;
}) {
  const plugin = packages.get({ id });
  const entry = plugin.mcpServers.find(({ name }) => name === server)?.localEntry;
  if (!plugin.enabled || !plugin.bundled || !entry) throw new Error('Enable the plugin to use this tool.');
  if (expectedRoot && expectedRoot !== plugin.root) throw new Error('The plugin changed before the request started.');
  return { plugin, entry };
}

export function bindLocalPluginMcp({ packages, appVersion }: { packages: PluginPackages; appVersion: string }) {
  const launchEnv = { DIFM_MCP_CLIENT_MODULE: import.meta.resolve('@jini-ai/mcp/federation'),
    // Jini's bundled servers load their MCP runtime from the host.
    JINI_PLUGIN_MCP_MODULE: import.meta.resolve('@jini-ai/mcp'),
    ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) };
  // The transport uses connection env values as literal secrets when scrubbing results.
  const resolver = { resolve: (input: Parameters<typeof IDENTITY_STDIO_LAUNCH_RESOLVER.resolve>[0]) => ({
    ...IDENTITY_STDIO_LAUNCH_RESOLVER.resolve(input), launchEnv,
  }) };
  const open = createDefaultConnect({ resolver, clientInfo: { name: 'Do It For Me', version: appVersion },
    messages: defaultFederationMessages, bearerToken: async () => undefined }, { logger: mcpLogger });
  const launch = ({ plugin, entry, id, tool, credential, endpoint, output, env, maxResultBytes, callTimeoutMs }: Launch) => open({ connection: {
    launch: { command: process.execPath, args: [path.join(plugin.root, entry)], cwd: plugin.root, env: pluginEnvironment({ credential, endpoint, output, env }) },
    config: { ...localLimits, maxResultBytes, callTimeoutMs, connectionId: id, label: plugin.name, allowedToolNames: [tool], writeAllowedToolNames: [] },
  } });
  const hold = bindHeldSessions(launch);
  const idle = bindIdleSessions(launch, packages);
  const scoped = bindScopedPluginCalls({ packages, launchEnv, open: ({ id, label, tool, maxResultBytes = mcpLimits.maxResultBytes, launch: { command, args, cwd, env } }) =>
    open({ connection: { launch: { command, args: [...args], cwd, env: { ...env } },
      config: { ...localLimits, maxResultBytes, connectionId: id, label, allowedToolNames: [tool], writeAllowedToolNames: [tool] } } }) });
  const call = async ({ id, server, credential, endpoint, output, expectedRoot, beforeCall, sessionSignal, env, maxResultBytes = mcpLimits.maxResultBytes,
    callTimeoutMs = mcpLimits.callTimeoutMs, ...request }: Call & LaunchOptions & { sessionSignal?: AbortSignal }) => {
    request.signal.throwIfAborted();
    const { plugin, entry } = localEntry({ packages, id, server, expectedRoot });
    const input = { plugin, entry, id, tool: request.tool, credential, endpoint, output, env, maxResultBytes, callTimeoutMs };
    const invoke = async (session: McpSessionPort) => {
      beforeCall?.();
      const data = await callLocalTool({ ...request, session, secretEnv: Boolean(env) });
      const current = packages.get({ id });
      if (!current.enabled || current.digest !== plugin.digest) throw new Error('The plugin changed while the request was running.');
      return data;
    };
    if (sessionSignal || !output) {
      const lease = sessionSignal ? hold.acquire(sessionSignal, input) : idle.acquire(input);
      try { return await lease.use(invoke); }
      catch (error) { await lease.close(); throw error; }
    }
    const session = await launch(input);
    try { return await invoke(session); }
    finally { await session.close({}); }
  };
  const refresh = () => { idle.refresh(); scoped.refresh(); };
  return Object.assign(call, { scoped: scoped.call, refresh, close: () => { scoped.close(); return Promise.all([hold.close(), idle.close()]); } });
}

export type LocalPluginMcp = ReturnType<typeof bindLocalPluginMcp>;
