import { AsyncLocalStorage } from 'node:async_hooks';
import { writeFile } from 'node:fs/promises';
import type { createAgentExecutor, McpJsonInjectionOptions } from '@jini-ai/daemon';
import type { Launch as AinsepLaunch } from './run-config.mjs';
export type { Launch as AinsepLaunch } from './run-config.mjs';
export type FixtureRunConfig = {
  claudeConfig: (content: string, launch: AinsepLaunch) => string;
  addClaudeServer: (file: string, launch: AinsepLaunch) => Promise<void>;
  addCodexServer: (directory: string, launch: AinsepLaunch) => Promise<void>;
};
type FixtureCompanion = {
  fixtureRunConfig: () => Promise<FixtureRunConfig>;
  fixtureLaunch: () => Promise<AinsepLaunch | undefined>;
};

type Ports = Parameters<typeof createAgentExecutor>[0];
type Server = { launch: AinsepLaunch; config: FixtureRunConfig };

export function bindFixtureBrowserRun(ainsep: FixtureCompanion) {
  const runServer = new AsyncLocalStorage<Server | undefined>();
  return {
    start: async (interactive: boolean, run: () => Promise<void>) => {
      if (!interactive) return runServer.run(undefined, run);
      const launch = await ainsep.fixtureLaunch();
      if (!launch) throw new Error('The isolated AINSEP fixture companion is unavailable.');
      return runServer.run({ launch, config: await ainsep.fixtureRunConfig() }, run);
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
