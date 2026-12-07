import { createAgentRuntimeBindings, createNativeAgentRuntime, getRuntimeModelDiscoveryDeps, modelDiscoveryForDef, probeAgentModels, resolveAgentLaunch } from '@jini-ai/agent-runtime';
import { createAtomicWriterPort, createFileLockPort } from '@jini-ai/node-adapters/fs';
import { createProcessControlPort, nodeCommandShell, nodeSpawnPort } from '@jini-ai/node-adapters/process';
import { backupOriginalOnce, withFileLock, writeFileAtomicAsync, writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { readLoginShellEnvironment } from '@jini-ai/platform/child-environment';
import { listProcessSnapshots, stopProcesses, waitForProcessExit } from '@jini-ai/platform/process';
import { bindAgentScan, desktopAgentDef, scanSetupEngines, type ScanAgents } from './desktop-agent-inventory.ts';
import { bindDesktopCliCapabilities } from './adapters/cli-capabilities.ts';
import { usesScopedChatMcp } from './desktop-agent-turn-policy.ts';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { installOwnedJsonAgent, planAgentInstall, type McpLaunchSpec } from '@jini-ai/mcp';
import type { GeminiTools } from './commands/gemini-tools.ts';

type NativeRuntime = ReturnType<typeof createNativeAgentRuntime>;
type RuntimeBindings = ReturnType<typeof createAgentRuntimeBindings>;
type ReadLogin = typeof readLoginShellEnvironment;

function bindDesktopExecution({ env }: { env: NodeJS.ProcessEnv }) {
  return {
    spawn: nodeSpawnPort,
    processes: createProcessControlPort({ functions: { listProcessSnapshots, stopProcesses, waitForProcessExit } }),
    fileLock: createFileLockPort({ withFileLock }),
    writer: createAtomicWriterPort({ writeFileAtomicAsync, writeJsonFileAtomicAsync, backupOriginalOnce }),
    commandShell: nodeCommandShell({ env }),
  };
}

function bindDesktopModels({ runtime, models }: {
  runtime: NativeRuntime; models: ReturnType<typeof createAgentRuntimeBindings>['models'];
}) {
  const deps = getRuntimeModelDiscoveryDeps({ state: runtime.state });
  return {
    ...models,
    resolveForLaunch: async (input: Parameters<typeof models.resolveForLaunch>[0], options?: Parameters<typeof models.resolveForLaunch>[1]) => {
      const { def, context, effort } = input;
      if (context.model || (effort && effort !== 'default')) return models.resolveForLaunch(input, options);
      // Some adapters publish no concrete model. Their argv/ACP adapters accept "default" as a request to keep the CLI's choice.
      const catalog = await modelDiscoveryForDef(def).discoverModels({ context }, { ...options, deps, staleWhileRevalidate: true });
      return { model: 'default', catalog, resolution: { status: 'unresolved' as const, reason: 'Using the CLI default.' } };
    },
  };
}

function bindDesktopRuntime({ runtime, readEnv, bindings }: { runtime: NativeRuntime; readEnv: () => NodeJS.ProcessEnv; bindings: RuntimeBindings }) {
  return {
    ...bindings,
    defs: {
      ...bindings.defs,
      get: ({ id }: { id: string }) => {
        if (!desktopAgentDef({ id })) return null;
        const original = bindings.defs.get({ id });
        const def = original && bindDesktopCliCapabilities({ def: original });
        // The pinned Jini definitions omit the per-run MCP isolation declaration.
        return def && usesScopedChatMcp({ id }) && def.externalMcpInjection !== 'env-passthrough'
          ? { ...def, mcpIsolation: { perRun: 'DIFM run-scoped MCP configuration' } }
          : def;
      },
    },
    launch: {
      ...bindings.launch,
      resolve: (required: Parameters<typeof resolveAgentLaunch>[0], optional?: Parameters<typeof resolveAgentLaunch>[1]) => {
        const env = readEnv();
        const resolvedEnv = { ...env, PATH: optional?.configuredEnv?.PATH ?? env.PATH };
        return resolveAgentLaunch(required, { ...optional, env: resolvedEnv, state: runtime.state });
      },
    },
    models: bindDesktopModels({ runtime, models: bindings.models }),
  };
}

async function readAgentEnv({ baseEnv, readLogin }: { baseEnv: NodeJS.ProcessEnv; readLogin: ReadLogin }): Promise<NodeJS.ProcessEnv> {
  const login = await readLogin({ baseEnv, excludedPrefixes: ['DIFM_', 'JINI_'], excludedKeys: ['DATABASE_URL'] });
  // Import PATH from the shell without inheriting credentials or other settings from it.
  const baseEntries = Object.entries(baseEnv);
  const isPath = ([key]: [string, string | undefined]) => key.toUpperCase() === 'PATH';
  const pathEntry = Object.entries(login).findLast(isPath) ?? baseEntries.findLast(isPath);
  const env = Object.fromEntries(baseEntries.filter((entry) => !isPath(entry)));
  return { ...env, PATH: pathEntry?.[1] };
}

function bindInventory({ runtime, readEnv }: { runtime: NativeRuntime; readEnv: () => Promise<NodeJS.ProcessEnv> }) {
  let env = runtime.hostEnv;
  const scan = bindAgentScan({
    resolveLaunch: (required) => resolveAgentLaunch(required, { env, state: runtime.state }),
    probeModels: (required, optional) => probeAgentModels(required, { env, state: runtime.state, force: optional?.force }),
  });
  const scanAgents: ScanAgents = async (input) => {
    if (input.rescan) env = await readEnv();
    return scan(input);
  };
  return {
    readEnv: () => env,
    scanAgents,
    setupEngines: async () => {
      env = await readEnv();
      return scanSetupEngines({ env, resolveLaunch: (required) => resolveAgentLaunch(required, { env, state: runtime.state }) });
    },
  };
}

function bridgeLaunch(env: NodeJS.ProcessEnv): McpLaunchSpec {
  const electron = Boolean(process.versions.electron);
  // pnpm keeps the npm_* lifecycle names.
  const devNode = electron ? env['npm_node_execpath'] : undefined;
  return {
    // Electron dev and the Node eval host resolve the same connector from the same checkout.
    command: devNode || process.execPath, args: [fileURLToPath(import.meta.resolve('@jini-ai/mcp/bin'))],
    env: electron && !devNode ? { ELECTRON_RUN_AS_NODE: '1' } : {},
  };
}

async function withEngineAdapters({ bindings, bundledDir, userData, files, env }: {
  bindings: RuntimeBindings; bundledDir?: string; userData?: string; files: ReturnType<typeof bindDesktopExecution>; env: NodeJS.ProcessEnv;
}): Promise<{ bindings: RuntimeBindings; geminiTools?: GeminiTools }> {
  if (!bundledDir || !userData) return { bindings };
  const adapters = join(bundledDir, 'engine-adapters');
  // The adapters ship outside app.asar and cannot resolve packages inside it.
  const mcpInstaller = { installOwnedJsonAgent, planAgentInstall };
  const [agy, codex, tools] = await Promise.all([
    import(pathToFileURL(join(adapters, 'native-session.mjs')).href) as Promise<{ bindAntigravityResume: (input: RuntimeBindings) => RuntimeBindings }>,
    import(pathToFileURL(join(adapters, 'session-store.mjs')).href) as Promise<{ bindCodexSessionStore: (input: RuntimeBindings, userData: string) => RuntimeBindings }>,
    import(pathToFileURL(join(adapters, 'workspace-tools.mjs')).href) as Promise<{ bindAntigravityTools: (input: {
      home: string; launch: McpLaunchSpec; files: typeof files; bindings: RuntimeBindings; mcpInstaller: typeof mcpInstaller;
    }) => GeminiTools }>,
  ]);
  return { bindings: codex.bindCodexSessionStore(agy.bindAntigravityResume(bindings), userData),
    geminiTools: tools.bindAntigravityTools({ home: homedir(), launch: bridgeLaunch(env), files, bindings, mcpInstaller }) };
}

export async function createDesktopAgentRuntime({ baseEnv, bundledDir, userData }: { baseEnv: NodeJS.ProcessEnv; bundledDir?: string; userData?: string }, {
  readLogin = readLoginShellEnvironment,
}: { readLogin?: ReadLogin } = {}) {
  const explicitPath = baseEnv['DIFM_AGENT_PATH'];
  const loginEnv = (): Promise<NodeJS.ProcessEnv> => explicitPath ? Promise.resolve({ ...baseEnv, PATH: explicitPath }) : readAgentEnv({ baseEnv, readLogin });
  const hostEnv = await loginEnv();
  const runtime = createNativeAgentRuntime({ env: hostEnv }, { codex: { disablePlugins: true } });
  const { readEnv, scanAgents, setupEngines } = bindInventory({ runtime, readEnv: loginEnv });
  const execution = bindDesktopExecution({ env: hostEnv });
  const adapters = await withEngineAdapters({ bindings: createAgentRuntimeBindings({ runtime }), bundledDir, userData, files: execution, env: hostEnv });
  const bindings = bindDesktopRuntime({ runtime, readEnv, bindings: adapters.bindings });
  return {
    hostEnv, bindings, scanAgents, setupEngines, dispose: () => runtime.dispose({}),
    execution, geminiTools: adapters.geminiTools,
    readPath: () => readEnv().PATH,
    isAgentInstalled: ({ id }: { id: string }) => {
      const def = bindings.defs.get({ id });
      return def !== null && Boolean(bindings.launch.resolve({ def }).launchPath);
    },
  };
}
