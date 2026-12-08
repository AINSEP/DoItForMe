import type { createAgentExecutor } from '@jini-ai/daemon';
import type { CodexStartupTimings } from './timings.mjs';
import type { bindCodexCatalogCache } from './catalog-cache.mjs';

type ExecutorPorts = Parameters<typeof createAgentExecutor>[0];
type ExecutorOptions = NonNullable<Parameters<typeof createAgentExecutor>[1]>;

function observeSpawn(spawn: ExecutorPorts['runtime']['spawn'], timings: CodexStartupTimings): typeof spawn {
  if (!timings.enabled) return spawn;
  return (...args) => {
    const trace = timings.current();
    timings.mark(trace, 'spawn_start');
    try {
      const child = spawn(...args);
      if (trace) {
        child.once('spawn', () => timings.mark(trace, 'child_spawned'));
        child.stdout?.once('data', () => timings.mark(trace, 'first_child_stdout'));
        child.stderr?.once('data', () => timings.mark(trace, 'first_child_stderr'));
      }
      return child;
    } finally {
      timings.mark(trace, 'spawn_end');
    }
  };
}

export function timeExecutor(input: ExecutorPorts, timings: CodexStartupTimings, cacheCatalog: ReturnType<typeof bindCodexCatalogCache>): ExecutorPorts {
  const { agentRuntime, runtime } = input;
  return {
    ...input,
    agentRuntime: {
      ...agentRuntime,
      defs: { ...agentRuntime.defs, ensureCapabilities: async (...args) => {
        const trace = timings.current();
        timings.mark(trace, 'capabilities_start');
        try { return await agentRuntime.defs.ensureCapabilities(...args); }
        finally { timings.mark(trace, 'capabilities_end'); }
      } },
      launch: { ...agentRuntime.launch, resolve: (...args) => {
        const trace = timings.current();
        timings.mark(trace, 'launch_resolve_start');
        try { return agentRuntime.launch.resolve(...args); }
        finally { timings.mark(trace, 'launch_resolve_end'); }
      } },
      models: { ...agentRuntime.models, resolveForLaunch: async (...args) => {
        const trace = timings.current();
        timings.mark(trace, 'model_resolve_start');
        try { return await agentRuntime.models.resolveForLaunch(...args); }
        finally { timings.mark(trace, 'model_resolve_end'); }
      } },
      strategies: { ...agentRuntime.strategies, for: (args) => {
        const strategies = agentRuntime.strategies.for(args);
        const home = strategies.mcpHome;
        if (!home || args.def.id !== 'codex') return strategies;
        return { ...strategies, mcpHome: { ...home, stage: async (...stageArgs) => {
          const trace = timings.current();
          timings.mark(trace, 'home_stage_start');
          try {
            const staged = await home.stage(...stageArgs);
            const [{ hostEnv, nativeToolAccess, nativeCapabilities }] = stageArgs;
            if (staged.kind !== 'staged' || (nativeToolAccess !== false && nativeCapabilities?.userSettings !== false)) return staged;
            return { ...staged, home: await cacheCatalog(staged.home, hostEnv) };
          }
          finally { timings.mark(trace, 'home_stage_end'); }
        } } };
      } },
    },
    runtime: { ...runtime, spawn: observeSpawn(runtime.spawn, timings) },
  };
}

export function timeBridgeConfig(input: NonNullable<ExecutorOptions['mcpJsonInjection']>,
  timings: CodexStartupTimings): NonNullable<ExecutorOptions['mcpJsonInjection']> {
  if (!timings.enabled) return input;
  const { credential, startupToolIds, prepareHttp } = input;
  return { ...input,
    ...(credential && { credential: (args) => {
      timings.mark(timings.get(args.runId), 'bridge_config_start');
      return credential(args);
    } }),
    ...(startupToolIds && { startupToolIds: (...args) => {
      const ids = startupToolIds(...args);
      const trace = timings.get(args[0].runId);
      if (trace) trace.expected = new Set(ids).size;
      timings.mark(trace, 'bridge_config_end', { count: trace?.expected });
      return ids;
    } }),
    ...(prepareHttp && { prepareHttp: async (...args) => {
      const trace = timings.get(args[0].runId);
      timings.mark(trace, 'http_prepare_start');
      try {
        const endpoint = await prepareHttp(...args);
        timings.mark(trace, 'http_prepare_end', { status: 'ready' });
        return endpoint;
      } catch (error) {
        timings.mark(trace, 'http_prepare_end', { status: 'fallback' });
        throw error;
      }
    } }),
  };
}
