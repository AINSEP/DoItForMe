import path from 'node:path';
import { defaultFederationMessages, type McpSessionPort } from '@jini-ai/mcp/federation';
import { createDefaultConnect, IDENTITY_STDIO_LAUNCH_RESOLVER } from '@jini-ai/mcp/federation/stdio';
import { z } from 'zod';
import { mcpLimits } from '../external-mcp-connection.ts';
import { mcpLogger } from '../external-mcp-credentials.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginRecord } from './registry.ts';

const resultText = z.array(z.object({ type: z.literal('text'), text: z.string().max(300) })).length(1);
type Call = { id: string; server: string; tool: string; args: Record<string, unknown>; signal: AbortSignal; maxResultChars?: number; maxResultBytes?: number; callTimeoutMs?: number };
type LaunchOptions = { credential?: string; endpoint?: string; expectedRoot?: string; beforeCall?: () => void };

function pluginEnvironment({ credential, endpoint }: LaunchOptions): Record<string, string> {
  return { ...(credential ? { DIFM_PLUGIN_API_KEY: credential } : {}), ...(endpoint ? { DIFM_PLUGIN_ENDPOINT: endpoint } : {}) };
}

async function callLocalTool({ session, tool, args, signal, maxResultChars = 64_000 }: Omit<Call, 'id' | 'server'> & { session: McpSessionPort }) {
  signal.throwIfAborted();
  const result = await session.callTool({ name: tool, arguments: args }, { signal });
  if (result.isError) {
    const error = resultText.safeParse(result.content);
    const message = error.success ? error.data[0]?.text : undefined;
    throw new Error(message && !args['credential'] ? message : 'The plugin could not complete this request.');
  }
  if (JSON.stringify(result.structuredContent ?? null).length > maxResultChars) throw new Error('The plugin response is too large.');
  return result.structuredContent;
}

function pluginEntry({ plugin, server, expectedRoot }: { plugin: PluginRecord; server: string; expectedRoot?: string }) {
  const entry = plugin.mcpServers.find(({ name }) => name === server)?.localEntry;
  if (!plugin.enabled || !plugin.bundled || !entry) throw new Error('Enable the plugin to use this tool.');
  if (expectedRoot && expectedRoot !== plugin.root) throw new Error('The plugin changed before the request started.');
  return path.join(plugin.root, entry);
}

export function bindLocalPluginMcp({ packages, appVersion }: { packages: PluginPackages; appVersion: string }) {
  const launchEnv = { DIFM_MCP_CLIENT_MODULE: import.meta.resolve('@jini-ai/mcp/federation'),
    ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) };
  // The transport uses connection env values as literal secrets when scrubbing results.
  const resolver = { resolve: (input: Parameters<typeof IDENTITY_STDIO_LAUNCH_RESOLVER.resolve>[0]) => ({
    ...IDENTITY_STDIO_LAUNCH_RESOLVER.resolve(input), launchEnv,
  }) };
  const open = createDefaultConnect({ resolver, clientInfo: { name: 'Do It For Me', version: appVersion },
    messages: defaultFederationMessages, bearerToken: async () => undefined }, { logger: mcpLogger });
  return async ({ id, server, credential, endpoint, expectedRoot, beforeCall, maxResultBytes = mcpLimits.maxResultBytes, callTimeoutMs = mcpLimits.callTimeoutMs, ...request }: Call & LaunchOptions) => {
    request.signal.throwIfAborted();
    const plugin = packages.get({ id });
    const entry = pluginEntry({ plugin, server, expectedRoot });
    const session = await open({ connection: {
      launch: { command: process.execPath, args: [entry], cwd: plugin.root, env: pluginEnvironment({ credential, endpoint }) },
      config: { ...mcpLimits, maxResultBytes, callTimeoutMs, connectionId: id, label: plugin.name, allowedToolNames: [request.tool], writeAllowedToolNames: [] },
    } });
    try {
      beforeCall?.();
      const data = await callLocalTool({ ...request, session });
      const current = packages.get({ id });
      if (!current.enabled || current.digest !== plugin.digest) throw new Error('The plugin changed while the request was running.');
      return data;
    } finally {
      await session.close({});
    }
  };
}

export type LocalPluginMcp = ReturnType<typeof bindLocalPluginMcp>;
