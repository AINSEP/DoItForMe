import { AsyncLocalStorage } from 'node:async_hooks';
import { writeFile } from 'node:fs/promises';
import type { createAgentExecutor, McpJsonInjectionOptions } from '@jini-ai/daemon';
import type { Ainsep, AinsepLaunch } from './service.ts';

type Ports = Parameters<typeof createAgentExecutor>[0];
type Config = Awaited<ReturnType<Ainsep['runConfig']>>;
type Server = { launch: AinsepLaunch; config: Config };

export function bindBrowserRunConfig(ainsep: Ainsep) {
  const runServer = new AsyncLocalStorage<Server | undefined>();
  return {
    start: async (interactive: boolean, run: () => Promise<void>) => {
      const launch = interactive ? await ainsep.launch().catch(() => undefined) : undefined;
      // A failed config import falls back to a normal run without AINSEP, like a failed launch.
      const config = launch ? await ainsep.runConfig().catch(() => undefined) : undefined;
      const server = launch && config ? { launch, config } : undefined;
      return runServer.run(server, run);
    },
    ports: (ports: Ports): Ports => {
      const agentRuntime = ports.agentRuntime;
      return { ...ports, agentRuntime: { ...agentRuntime, strategies: { for: (input) => {
        const base = agentRuntime.strategies.for(input);
        return browserStrategies(base, runServer.getStore());
      } } } };
    },
    injection: (injection: McpJsonInjectionOptions): McpJsonInjectionOptions => ({
      ...injection,
      // Claude's stdio fallback uses the same server as its HTTP-bridge config.
      writeFile: async ({ path, content }) => {
        const server = runServer.getStore();
        const staged = server ? server.config.claudeConfig(content, server.launch) : content;
        if (injection.writeFile) await injection.writeFile({ path, content: staged });
        else await writeFile(path, staged, { mode: 0o600 });
      },
    }),
  };
}

type Strategies = ReturnType<Ports['agentRuntime']['strategies']['for']>;

function browserStrategies(base: Strategies, server?: Server): Strategies {
  if (!server) return base;
  const { config, launch } = server;
  const { mcpConfigFile, mcpHome } = base;
  return { ...base, ...(mcpConfigFile && { mcpConfigFile: { ...mcpConfigFile, prepareHttp: async (...args) => {
    const prepared = await mcpConfigFile.prepareHttp(...args);
    try { await config.addClaudeServer(prepared.path, launch); return prepared; }
    catch (error) { await prepared.cleanup(); throw error; }
  } } }), ...(mcpHome && { mcpHome: { ...mcpHome, stage: async (...args) => {
    const staged = await mcpHome.stage(...args);
    if (staged.kind !== 'staged') return staged;
    try { await config.addCodexServer(staged.home.path, launch); return staged; }
    catch (error) { await staged.home.cleanup(); throw error; }
  } } }) };
}
