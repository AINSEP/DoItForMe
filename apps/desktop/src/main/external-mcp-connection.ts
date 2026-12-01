import { createHash } from 'node:crypto';
import { defaultFederationMessages, type McpBearerTokenSupplier, type McpSessionPort, type RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { createDefaultConnect, IDENTITY_STDIO_LAUNCH_RESOLVER } from '@jini-ai/mcp/federation/stdio';
import type { McpSource } from './external-mcp-store.ts';
import { createMcpResponseGuard, mcpLogger, readMcpToken, type ConnectionSecrets } from './external-mcp-credentials.ts';

export const mcpLimits = { connectTimeoutMs: 5000, callTimeoutMs: 30_000, maxTools: 128, maxResultBytes: 16_384 };

export function bindMcpConnection({ appVersion, credentials, bearerFor }: { appVersion: string; credentials?: ConnectionSecrets; bearerFor?: (source: McpSource) => McpBearerTokenSupplier | undefined }, { connect = createDefaultConnect } = {}) {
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
    const token = await readMcpToken({ credentials, id, env: true });
    const env = token?.envName ? { [token.envName]: token.value } : {};
    const session = await open({ connection: { launch: { command: config.command, args: config.args, env }, config: common } });
    return guard({ session, token: token?.value });
  };
}

export function fingerprintTool({ tool }: { tool: RemoteToolDescriptor }): string {
  return createHash('sha256').update(JSON.stringify([tool.name, tool.inputSchema, tool.annotations])).digest('hex');
}

export function readEligible({ tool }: { tool: RemoteToolDescriptor }): boolean {
  return tool.annotations?.readOnlyHint !== false && tool.annotations?.destructiveHint !== true;
}
