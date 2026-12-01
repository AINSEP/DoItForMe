import type { createAgentRuntimeBindings } from '@jini-ai/agent-runtime';

type Def = NonNullable<ReturnType<ReturnType<typeof createAgentRuntimeBindings>['defs']['get']>>;

export function bindDesktopCliCapabilities({ def }: { def: Def }): Def {
  if (def.id === 'opencode') return {
    ...def,
    buildArgs: (args, options) => [...def.buildArgs(args, options), ...(args.imagePaths ?? []).flatMap((file) => ['--file', file])],
  };
  if (def.id !== 'codex') return def;
  return {
    ...def,
    buildArgs: (args, options) => {
      const argv = def.buildArgs(args, options);
      return options?.options?.nativeCapabilities?.web === true ? ['-c', 'web_search="live"', ...argv] : argv;
    },
  };
}
