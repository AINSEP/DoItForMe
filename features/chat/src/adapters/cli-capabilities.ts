import type { createAgentRuntimeBindings } from '@jini-ai/agent-runtime';

type Def = NonNullable<ReturnType<ReturnType<typeof createAgentRuntimeBindings>['defs']['get']>>;

export function bindDesktopCliCapabilities({ def }: { def: Def }): Def {
  if (def.id !== 'codex') return def;
  return {
    ...def,
    buildArgs: (args, options) => {
      const argv = def.buildArgs(args, options);
      if (options?.options?.nativeCapabilities?.web !== true) return argv;
      // The setting goes after the subcommand: Jini opens a live session, which holds the delete approval
      // card, only for a launch that begins with `exec`. A run with Full CLI access is refused without one.
      const command = argv[1] === 'resume' ? 2 : 1;
      return [...argv.slice(0, command), '-c', 'web_search="live"', ...argv.slice(command)];
    },
  };
}
