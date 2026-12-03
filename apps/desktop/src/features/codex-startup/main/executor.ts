import type { createAgentExecutor } from '@jini-ai/daemon';
import type { CodexStartupTimings } from './timings.ts';

type ExecutorPorts = Parameters<typeof createAgentExecutor>[0];
type ExecutorOptions = NonNullable<Parameters<typeof createAgentExecutor>[1]>;

export function timeExecutor(input: ExecutorPorts, timings: CodexStartupTimings): ExecutorPorts {
  if (!timings.enabled) return input;
  const { agentRuntime, runtime } = input;
  return {
    ...input,
    agentRuntime: {
      ...agentRuntime,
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
          try { return await home.stage(...stageArgs); }
          finally { timings.mark(trace, 'home_stage_end'); }
        } } };
      } },
    },
    runtime: { ...runtime, spawn: (...args) => {
      const trace = timings.current();
      timings.mark(trace, 'spawn_start');
      try { return runtime.spawn(...args); }
      finally { timings.mark(trace, 'spawn_end'); }
    } },
  };
}

export function timeBridgeConfig(input: NonNullable<ExecutorOptions['mcpJsonInjection']>,
  timings: CodexStartupTimings): NonNullable<ExecutorOptions['mcpJsonInjection']> {
  if (!timings.enabled) return input;
  const { credential, startupToolIds } = input;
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
  };
}
