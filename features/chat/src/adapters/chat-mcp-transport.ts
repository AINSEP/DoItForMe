import type { McpJsonInjectionOptions } from '@jini-ai/daemon';
import { assembleRunToolHost, COMMAND_SURFACE_GUIDANCE, META_TOOLS, type McpToolDef, MCP_HTTP_SESSION_MODE_SUPPORTED, startMcpHttpToolServer } from '@jini-ai/mcp';

export type CommandMcpMount = (input: { runId: string; daemonUrl: string; bearer: string }) => McpToolDef[];

export function withRunHttpMcp(injection: McpJsonInjectionOptions, commandTools: CommandMcpMount): McpJsonInjectionOptions {
  if (!MCP_HTTP_SESSION_MODE_SUPPORTED) return injection;
  const { credential, daemonUrl } = injection;
  return { ...injection, prepareHttp: async ({ runId }, options) => {
    const bearer = await credential?.({ runId });
    if (!bearer) throw new Error('The run tool bridge requires a callback credential.');
    const { required, options: assembled } = await assembleRunToolHost({ runId, resolveBaseUrl: () => daemonUrl }, {
      ...options, credential: bearer,
    });
    const tools = [
      ...required.tools.filter(({ name }) => !Object.values(META_TOOLS).some((id) => name === id)),
      ...commandTools({ runId, daemonUrl, bearer }),
    ];
    return startMcpHttpToolServer({ ...required, tools }, {
      ...assembled, instructions: COMMAND_SURFACE_GUIDANCE, sessionMode: true,
      warn: (message) => console.warn('[difm] Chat MCP:', message),
    });
  } };
}
