import type { McpJsonInjectionOptions } from '@jini-ai/daemon';
import { assembleRunToolHost, MCP_HTTP_SESSION_MODE_SUPPORTED, startMcpHttpToolServer } from '@jini-ai/mcp';

export function withRunHttpMcp(injection: McpJsonInjectionOptions): McpJsonInjectionOptions {
  if (!MCP_HTTP_SESSION_MODE_SUPPORTED) return injection;
  const { credential, daemonUrl } = injection;
  return { ...injection, prepareHttp: async ({ runId }, options) => {
    const bearer = await credential?.({ runId });
    if (!bearer) throw new Error('The run tool bridge requires a callback credential.');
    const { required, options: assembled } = await assembleRunToolHost({ runId, resolveBaseUrl: () => daemonUrl }, {
      ...options, credential: bearer, runManagement: true, agentList: true,
    });
    return startMcpHttpToolServer(required, {
      ...assembled, sessionMode: true,
      warn: (message) => console.warn('[difm] Chat MCP:', message),
    });
  } };
}
