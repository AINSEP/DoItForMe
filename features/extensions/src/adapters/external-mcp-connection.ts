import { createHash } from 'node:crypto';
import { defaultFederationMessages, McpAuthFailedError, type McpBearerTokenSupplier, type McpSessionPort, type RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { createDefaultConnect, IDENTITY_STDIO_LAUNCH_RESOLVER } from '@jini-ai/mcp/federation/stdio';
import type { McpSource } from './external-mcp-store.ts';
import { createMcpResponseGuard, mcpLogger, readMcpToken, type ConnectionSecrets } from './external-mcp-credentials.ts';

// DIFM sets no tool-count cap. Jini's federation config requires a number, so pass the largest one.
export const mcpLimits = { connectTimeoutMs: 5000, callTimeoutMs: 30_000, maxTools: Number.MAX_SAFE_INTEGER, maxResultBytes: 16_384 };
// A stdio launch starts a process first; `npx -y <package>` resolves or downloads it, which takes 4 s warm and longer cold.
export const stdioConnectTimeoutMs = 60_000;

export function bindMcpConnection({ appVersion, credentials, bearerFor, stdioBearer }: {
  appVersion: string; credentials?: ConnectionSecrets; bearerFor?: (source: McpSource) => McpBearerTokenSupplier | undefined;
  stdioBearer?: (source: McpSource) => Promise<string | undefined>;
}, { connect = createDefaultConnect } = {}) {
  const { readBearer, trackBearer, guard } = createMcpResponseGuard();
  const open = connect({ resolver: IDENTITY_STDIO_LAUNCH_RESOLVER, clientInfo: { name: 'Do It For Me', version: appVersion },
    messages: defaultFederationMessages, bearerToken: async () => undefined }, { logger: mcpLogger,
    fetch: (url, init) => fetch(url, { ...init, redirect: 'error' }),
  });
  return async (source: McpSource): Promise<McpSessionPort> => {
    const { id, config } = source;
    const common = { ...mcpLimits, connectionId: id, label: config.label, allowedToolNames: [], writeAllowedToolNames: [] };
    if (config.transport === 'http') {
      const bearer = bearerFor?.(source);
      const session = await open({ connection: { launch: { url: config.url, headers: {} }, config: common,
        bearerToken: bearer ? async (input, options) => trackBearer(await bearer(input, options)) : () => readBearer({ credentials, id }),
      } });
      return guard({ session });
    }
    const stdio = { ...common, connectTimeoutMs: stdioConnectTimeoutMs };
    const launch = (env: Record<string, string>) => open({ connection: { launch: { command: config.command, args: config.args, env }, config: stdio } });
    if (source.managedStdio) return bindManagedStdio({ launch: async (env) => guard({ session: await launch(env), token: env['DIFM_MCP_ACCESS_TOKEN'] }), token: () => stdioBearer?.(source) ?? Promise.resolve(undefined) });
    const token = await readMcpToken({ credentials, id, env: true });
    const session = await launch(token?.envName ? { [token.envName]: token.value } : {});
    return guard({ session, token: token?.value });
  };
}

async function bindManagedStdio({ launch, token }: {
  launch: (env: Record<string, string>) => Promise<McpSessionPort>; token: () => Promise<string | undefined>;
}): Promise<McpSessionPort> {
  const lifetime = new AbortController();
  const mode: Record<string, string> = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {};
  const accessToken = async () => {
    const value = await token();
    if (!value || !/^[\x21-\x7e]+$/.test(value)) throw new McpAuthFailedError({ message: 'Sign in using the plugin connect card.' });
    return value;
  };
  await accessToken();
  return {
    listTools: async () => {
      const session = await launch(mode);
      try { return await session.listTools(); }
      finally { await session.close({}); }
    },
    callTool: async (request, options) => {
      const signal = options?.signal ? AbortSignal.any([lifetime.signal, options.signal]) : lifetime.signal;
      signal.throwIfAborted();
      const value = await accessToken();
      signal.throwIfAborted();
      // Each accepted call gets a fresh lease. Discovery receives no token.
      const session = await launch({ ...mode, DIFM_MCP_ACCESS_TOKEN: value });
      try { signal.throwIfAborted(); return await session.callTool(request, { signal }); }
      finally { await session.close({}); }
    },
    close: async () => { lifetime.abort(); },
  };
}

export function fingerprintTool({ tool }: { tool: RemoteToolDescriptor }): string {
  return createHash('sha256').update(JSON.stringify([tool.name, tool.inputSchema, tool.annotations])).digest('hex');
}

export function readEligible({ tool }: { tool: RemoteToolDescriptor }): boolean {
  return tool.annotations?.readOnlyHint !== false && tool.annotations?.destructiveHint !== true;
}
