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

const openCodeProfileNames = ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME'] as const;

export function openCodeProfileEnv({ env }: { env: NodeJS.ProcessEnv }) {
  const paths: Record<string, string> = {};
  for (const name of openCodeProfileNames) {
    const value = env[name];
    if (value) paths[name] = value;
  }
  return paths;
}

export function openCodeRunEnv({ profile }: { profile: Record<string, string> }) {
  const permission = { bash: 'deny', edit: 'deny', read: 'deny', glob: 'deny', grep: 'deny', task: 'deny',
    external_directory: 'deny', webfetch: 'deny', websearch: 'allow' };
  return { ...profile, OPENCODE_ENABLE_EXA: '1', OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission }) };
}
