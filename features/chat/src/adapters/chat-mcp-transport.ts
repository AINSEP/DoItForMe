import type { McpJsonInjectionOptions } from '@jini-ai/daemon';
import { assembleRunToolHost, MCP_HTTP_SESSION_MODE_SUPPORTED, startMcpHttpToolServer } from '@jini-ai/mcp';

export function withRunHttpMcp(injection: McpJsonInjectionOptions): McpJsonInjectionOptions {
  if (!MCP_HTTP_SESSION_MODE_SUPPORTED) return injection;
  const { credential, daemonUrl } = injection;
  return { ...injection, prepareHttp: async ({ runId }, options) => {
    const bearer = await credential?.({ runId });
    if (!bearer) throw new Error('The run tool bridge requires a callback credential.');
    const { required, options: assembled } = await assembleRunToolHost({ runId, resolveBaseUrl: () => daemonUrl }, {
      ...options, credential: bearer,
    });
    // Jini 0.7.8 always emits a generic gateway instruction, even for
    // catalog-only guidance. Only rewrite descriptions explicitly owned by DIFM.
    const tools = required.tools.map((tool) => tool.name !== 'describe_tool' ? tool : {
      ...tool,
      handler: async (input: Parameters<typeof tool.handler>[0]) => {
        const result = await tool.handler(input);
        const entry = result as { targetToolIds?: string[]; id?: string; inputSchema?: unknown };
        return entry?.targetToolIds?.includes('run_command') && entry.inputSchema && typeof entry.id === 'string'
          ? { ...entry, callAs: 'gateway', call: `Use run_command with {"command":${JSON.stringify(entry.id)},"input":{...}}.` } : result;
      },
    });
    return startMcpHttpToolServer({ ...required, tools }, {
      ...assembled, sessionMode: true,
      warn: (message) => console.warn('[difm] Chat MCP:', message),
    });
  } };
}
