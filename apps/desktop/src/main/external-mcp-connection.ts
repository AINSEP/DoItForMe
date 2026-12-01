import { createHash } from 'node:crypto';
import { defaultFederationMessages, type McpSessionPort, type RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { createDefaultConnect, IDENTITY_STDIO_LAUNCH_RESOLVER } from '@jini-ai/mcp/federation/stdio';
import type { McpSourceInput } from '../contracts/external-mcp.ts';

export const mcpLimits = { connectTimeoutMs: 5000, callTimeoutMs: 30_000, maxTools: 128, maxResultBytes: 16_384 };

export function bindMcpConnection({ appVersion }: { appVersion: string }, { connect = createDefaultConnect } = {}) {
  const open = connect({ resolver: IDENTITY_STDIO_LAUNCH_RESOLVER, clientInfo: { name: 'Do It For Me', version: appVersion },
    messages: defaultFederationMessages, bearerToken: async () => undefined });
  return ({ id, config }: { id: string; config: McpSourceInput }): Promise<McpSessionPort> => {
    const spec = config.transport === 'http' ? { url: config.url, headers: {} } : { command: config.command, args: config.args, env: {} };
    return open({ connection: { launch: spec, config: { ...mcpLimits, connectionId: id, label: config.label, allowedToolNames: [], writeAllowedToolNames: [] } } });
  };
}

export function fingerprintTool({ tool }: { tool: RemoteToolDescriptor }): string {
  return createHash('sha256').update(JSON.stringify([tool.name, tool.inputSchema, tool.annotations])).digest('hex');
}

export function readEligible({ tool }: { tool: RemoteToolDescriptor }): boolean {
  return tool.annotations?.readOnlyHint !== false && tool.annotations?.destructiveHint !== true;
}
