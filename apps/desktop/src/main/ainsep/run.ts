import { AsyncLocalStorage } from 'node:async_hooks';
import { writeFile } from 'node:fs/promises';
import type { createAgentExecutor, McpJsonInjectionOptions, RunLifecycle } from '@jini-ai/daemon';
import type { Ainsep, AinsepLaunch } from './service.ts';

type Executor = ReturnType<typeof createAgentExecutor>;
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
    runAgy: async (executor: Executor, input: Parameters<Executor['run']>[0],
      options: Parameters<Executor['run']>[1], injection: McpJsonInjectionOptions, lifecycle: RunLifecycle) => {
      const staged = await prepareAgy({ input, injection, launch: runServer.getStore()?.launch, config: ainsep.runConfig }).catch(() => undefined);
      if (!staged) return executor.run(input, options);
      try {
        await executor.run({ ...input, cwd: staged.directory }, options);
        void lifecycle.waitForTerminal({ runId: input.runId }).finally(staged.cleanup).catch(() => {});
      } catch (error) {
        await staged.cleanup();
        throw error;
      }
    },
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

async function prepareAgy({ input, injection, launch, config }: {
  input: Parameters<Executor['run']>[0]; injection: McpJsonInjectionOptions; launch?: AinsepLaunch; config: Ainsep['runConfig'];
}) {
  const { runId, cwd } = input;
  // The scoped HTTP listener keeps the daemon callback token out of agy's inherited environment.
  const bridge = await injection.prepareHttp?.({ runId }, { startupToolIds: injection.startupToolIds?.({ runId }) });
  if (!bridge) return;
  try {
    const staged = await (await config()).stageAgyWorkspace({ cwd, launch, bridge });
    return { directory: staged.directory, cleanup: async () => {
      await Promise.all([bridge.close({}), staged.cleanup()]);
    } };
  } catch (error) {
    await bridge.close({});
    throw error;
  }
}
