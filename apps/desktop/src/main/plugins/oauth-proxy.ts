import { rememberSecret } from '../../contracts/redaction.ts';
import { McpAuthFailedError, type McpSessionPort } from '@jini-ai/mcp/federation';
import { z } from 'zod';
import type { McpConnectionAdapter } from '../external-mcp-adapter.ts';
import type { bindMcpConnection } from '../external-mcp-connection.ts';
import { scrubCredentialValues } from '../external-mcp-credentials.ts';
import type { OAuthDeclaration } from '../external-mcp-oauth.ts';
import type { McpSource } from '../external-mcp-store.ts';
import type { LocalPluginMcp } from './local-mcp.ts';

const result = z.object({ signInRequired: z.boolean().optional(), value: z.unknown() });
const tools = z.array(z.object({
  name: z.string(), description: z.string().optional(), inputSchema: z.unknown(),
  annotations: z.record(z.string(), z.unknown()).optional(),
})).max(128);
const reply = z.object({ content: z.unknown(), structuredContent: z.unknown(), isError: z.boolean().optional() });

function bindProxySession({ call, adapter, source, proxy }: {
  call: LocalPluginMcp; adapter: McpConnectionAdapter; source: McpSource; proxy: OAuthDeclaration & { proxyServer: string };
}): McpSessionPort {
  const { endpoint, pluginId: id, proxyServer: server } = proxy;
  const controller = new AbortController();
  const bearer = adapter.bearerFor(source);
  const run = async (tool: string, args: Record<string, unknown>, signal = controller.signal) => {
    const combined = signal === controller.signal ? signal : AbortSignal.any([signal, controller.signal]);
    const credential = await bearer?.({ url: endpoint }, { signal: combined });
    if (!credential) throw new McpAuthFailedError({ message: 'Connect the plugin account first.' });
    rememberSecret(credential);
    const parsed = result.parse(await call({ id, server, tool, args: { ...args, credential }, signal: combined }));
    if (parsed.signInRequired) throw new McpAuthFailedError({ message: 'Reconnect the plugin account.' });
    return scrubCredentialValues({ result: parsed.value, exactSecrets: [credential] });
  };
  return {
    listTools: async () => tools.parse(await run('proxy_list', {})),
    callTool: async ({ name, arguments: args }, options) => reply.parse(await run('proxy_call', { tool: name, args }, options?.signal)),
    close: async () => controller.abort(),
  };
}

export function withPluginOAuthProxy({ connect, declarations, adapter, call }: {
  connect: ReturnType<typeof bindMcpConnection>; declarations: () => OAuthDeclaration[]; adapter: McpConnectionAdapter; call: LocalPluginMcp;
}): ReturnType<typeof bindMcpConnection> {
  return async (source) => {
    const url = source.config.transport === 'http' ? source.config.url : undefined;
    const proxy = declarations().find(({ pluginId, endpoint, proxyServer }) => pluginId === source.pluginId && endpoint === url && proxyServer);
    return proxy?.proxyServer ? bindProxySession({ call, adapter, source, proxy: { ...proxy, proxyServer: proxy.proxyServer } }) : connect(source);
  };
}
