import { createProviderEnvResolver } from '@jini-ai/agent-runtime/provider-env';
import { createAgentRuntimeBindings, createNativeAgentRuntime, getRuntimeModelDiscoveryDeps, modelDiscoveryForDef, probeAgentModels, resolveAgentLaunch } from '@jini-ai/agent-runtime';
import { createAtomicWriterPort, createFileLockPort } from '@jini-ai/node-adapters/fs';
import { createProcessControlPort, nodeCommandShell, nodeSpawnPort } from '@jini-ai/node-adapters/process';
import { backupOriginalOnce, withFileLock, writeFileAtomicAsync, writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { readLoginShellEnvironment } from '@jini-ai/platform/child-environment';
import { listProcessSnapshots, stopProcesses, waitForProcessExit } from '@jini-ai/platform/process';
import { readFile, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isProviderModel, managedOpenCodeNotice } from '../core/open-code.ts';
import { bindAgentScan, desktopAgentDef, scanSetupEngines, type ScanAgents } from './desktop-agent-inventory.ts';
import { bindDesktopCliCapabilities } from './cli-capabilities.js';

import { operationError, rememberSecret, type GeminiTools } from '@difm/contracts';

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
      // Never let an empty or stale selection delegate to OpenCode's free default.
      if (def.id === 'opencode' && !isProviderModel(context.model)) throw new Error('Choose an OpenCode model.');
      if (context.model || (effort && effort !== 'default')) return models.resolveForLaunch(input, options);
      // Some adapters publish no concrete model. Their argv/ACP adapters accept "default" as a request to keep the CLI's choice.
      const catalog = await modelDiscoveryForDef(def).discoverModels({ context }, { ...options, deps, staleWhileRevalidate: true });
      return { model: 'default', catalog, resolution: { status: 'unresolved' as const, reason: 'Using the CLI default.' } };
    },
  };
}

function codexIsolatedArgs(argv: readonly string[]) {
  return ['plugins', 'apps', 'skill_mcp_dependency_install'].every((key) =>
    argv.some((value, i) => argv[i - 1] === '-c' && value === `features.${key}=false`));
}

/** Jini refuses to stage a private OpenCode home when a managed configuration exists, with no reason a person can read. */
async function hasManagedOpenCode(launch: RuntimeBindings['launch'], hostEnv: NodeJS.ProcessEnv) {
  try {
    const { home } = await launch.stageConfigHome({ policy: { openCodeIsolatedProviders: {} }, hostEnv });
    await rm(home, { recursive: true, force: true });
    return false;
  } catch (error) {
    // A file system error is not a managed configuration. The run itself reports that one.
    return !(error instanceof Error && 'code' in error);
  }
}

function bindConfigHomePlan(launch: RuntimeBindings['launch'], managed: boolean): RuntimeBindings['launch']['planConfigHome'] {
  return (input) => {
    const plan = launch.planConfigHome(input);
    return plan === true && managed ? managedOpenCodeNotice : plan;
  };
}

function bindDesktopRuntime({ runtime, readEnv, bindings, supportsRestrictedChat, managedOpenCode }: { runtime: NativeRuntime; readEnv: () => NodeJS.ProcessEnv; bindings: RuntimeBindings; supportsRestrictedChat: (input: { id: string }) => boolean; managedOpenCode: boolean }) {
  return {
    ...bindings,
    defs: {
      ...bindings.defs,
      get: ({ id }: { id: string }) => {
        if (!desktopAgentDef({ id })) return null;
        // Since Jini 0.7.16 only the Codex definition lacks per-run MCP isolation, so keep Jini's native checks for the others. Codex stages a per-run home and disables all other MCP sources.
        const original = bindings.defs.get({ id });
        const def = original && bindDesktopCliCapabilities({ def: original });
        // The pinned Jini definitions omit the per-run MCP isolation declaration.
        return def && id === 'codex' && supportsRestrictedChat({ id }) && !def.mcpIsolation
          ? { ...def, mcpIsolation: { perRun: 'DIFM staged Codex home', isolatedArgs: codexIsolatedArgs } }
          : def;
      },
    },
    launch: {
      ...bindings.launch,
      planConfigHome: bindConfigHomePlan(bindings.launch, managedOpenCode),
      resolve: (required: Parameters<typeof resolveAgentLaunch>[0], optional?: Parameters<typeof resolveAgentLaunch>[1]) => {
        const env = readEnv();
        const resolvedEnv = { ...env, PATH: optional?.configuredEnv?.PATH ?? env.PATH };
        return resolveAgentLaunch(required, { ...optional, env: resolvedEnv, state: runtime.state });
      },
    },
    models: bindDesktopModels({ runtime, models: bindings.models }),
  };
}

const readLoginShell = ({ baseEnv, readLogin }: { baseEnv: NodeJS.ProcessEnv; readLogin: ReadLogin }) =>
  readLogin({ baseEnv, excludedPrefixes: ['DIFM_', 'JINI_'], excludedKeys: ['DATABASE_URL'], excludedSuffixes: ['_ROOT_KEY'] });

async function readAgentEnv({ baseEnv, readLogin }: { baseEnv: NodeJS.ProcessEnv; readLogin: ReadLogin }): Promise<NodeJS.ProcessEnv> {
  const login = await readLoginShell({ baseEnv, readLogin });
  // Import PATH from the shell without inheriting credentials or other settings from it.
  const baseEntries = Object.entries(baseEnv);
  const isPath = ([key]: [string, string | undefined]) => key.toUpperCase() === 'PATH';
  const pathEntry = Object.entries(login).findLast(isPath) ?? baseEntries.findLast(isPath);
  const env = Object.fromEntries(baseEntries.filter((entry) => !isPath(entry)));
  return { ...env, PATH: pathEntry?.[1] };
}

// Only provider IDs leave this adapter. Never expose credential values or parse errors to the picker.
async function providerIds(env: NodeJS.ProcessEnv) {
  const data = env.XDG_DATA_HOME || join(env.HOME || homedir(), '.local', 'share');
  try {
    const entries: unknown = JSON.parse(await readFile(join(data, 'opencode', 'auth.json'), 'utf8'));
    return entries && typeof entries === 'object' ? Object.keys(entries) : [];
  } catch (error) {
    if (error instanceof SyntaxError || (error instanceof Error && 'code' in error)) return [];
    throw error;
  }
}

function bindInventory({ runtime, readEnv, readOpenCodeKey }: { readOpenCodeKey: () => Promise<string | undefined>; runtime: NativeRuntime; readEnv: () => Promise<NodeJS.ProcessEnv> }) {
  let env = runtime.hostEnv;
  let reading: Promise<NodeJS.ProcessEnv> | undefined;
  const refreshEnv = () => reading ??= readEnv().then((next) => (env = next)).finally(() => { reading = undefined; });
  const scan = bindAgentScan({
    providers: async () => {
      const ids = await providerIds(env);
      if (await readOpenCodeKey()) ids.push('opencode');
      return ids;
    },
    resolveLaunch: (required) => resolveAgentLaunch(required, { env, state: runtime.state }),
    probeModels: async (required, optional) => {
      if (required.def.id !== 'opencode') return probeAgentModels(required, { env, state: runtime.state, force: optional?.force });
      // Jini's probe cache can outlive a credential change. Keep the credential local to this launch.
      const key = await readOpenCodeKey();
      if (key) rememberSecret(key);
      const result = await probeAgentModels(required, {
        env: key ? { ...env, OPENCODE_API_KEY: key } : env, state: runtime.state, force: true,
      }).catch((error: unknown) => {
        if (!key) throw error;
        // The failure can repeat the key, so the reporter gets no error to quote and returns only these words.
        throw new Error(operationError({ error: null, fallback: 'Could not list OpenCode models.' }));
      });
      // A CLI can echo its environment in a label or diagnostic. Never publish that response.
      if (key && JSON.stringify(result).includes(key)) return { models: [] };
      return result;
    },
  });
  const scanAgents: ScanAgents = async (input) => {
    if (input.rescan) await refreshEnv();
    return scan(input);
  };
  return {
    readEnv: () => env,
    scanAgents,
    setupEngines: async (engineId?: string) => {
      const snapshot = await refreshEnv();
      return scanSetupEngines({ env: snapshot, engineId, state: runtime.state });
    },
  };
}

export type BundledEngineLoader = (input: {
  bindings: RuntimeBindings; bundledDir?: string; userData?: string;
  files: ReturnType<typeof bindDesktopExecution>; env: NodeJS.ProcessEnv;
}) => Promise<{ bindings: RuntimeBindings; geminiTools?: GeminiTools }>;

export interface DesktopAgentRuntime {
  hostEnv: NodeJS.ProcessEnv;
  bindings: RuntimeBindings;
  scanAgents: ScanAgents;
  setupEngines: ReturnType<typeof bindInventory>['setupEngines'];
  dispose: () => ReturnType<NativeRuntime['dispose']>;
  execution: ReturnType<typeof bindDesktopExecution>;
  geminiTools?: GeminiTools;
  readOpenCodeKey: () => Promise<string | undefined>;
  readPath: () => string | undefined;
  /** The login shell's environment, for turns that may use it; nothing named for the app or the host comes with it. */
  readLoginEnv: () => Promise<Record<string, string>>;
  isAgentInstalled: (input: { id: string }) => boolean;
}

export async function createDesktopAgentRuntime({ baseEnv, bundledDir, userData, supportsRestrictedChat, loadEngines, openCodeKey }: { openCodeKey?: () => Promise<string | undefined>; baseEnv: NodeJS.ProcessEnv; bundledDir?: string; userData?: string; supportsRestrictedChat: (input: { id: string }) => boolean; loadEngines?: BundledEngineLoader }, {
  readLogin = readLoginShellEnvironment,
}: { readLogin?: ReadLogin } = {}): Promise<DesktopAgentRuntime> {
  const explicitPath = baseEnv['DIFM_AGENT_PATH'];
  const loginEnv = (): Promise<NodeJS.ProcessEnv> => explicitPath ? Promise.resolve({ ...baseEnv, PATH: explicitPath }) : readAgentEnv({ baseEnv, readLogin });
  const hostEnv = await loginEnv();
  // A fresh staged home builds its own SQLite index before emitting stdout.
  // Scope that scan to DIFM rollouts. The native login is still owned by Codex.
  const runtime = createNativeAgentRuntime({ env: hostEnv }, { codex: { disablePlugins: true },
    appDataDir: userData });
  const readOpenCodeKey = async (): Promise<string | undefined> => (await keys.credentialEnv({ agentId: 'opencode' })).env['OPENCODE_API_KEY'];
  const { readEnv, scanAgents, setupEngines } = bindInventory({ runtime, readEnv: loginEnv, readOpenCodeKey });
  const keys = createProviderEnvResolver({ cliProviderKeys: { opencode: ['OPENCODE_API_KEY'] }, baseEnv: {}, loginShell: null }, {
    source: () => ({ OPENCODE_API_KEY: readEnv()['OPENCODE_API_KEY'] }),
    savedKeys: async ({ agentId, names }) => agentId === 'opencode' && names.includes('OPENCODE_API_KEY')
      ? { OPENCODE_API_KEY: await openCodeKey?.() } : {},
  });
  const execution = bindDesktopExecution({ env: hostEnv });
  const nativeBindings = createAgentRuntimeBindings({ runtime });
  const adapters = await loadEngines?.({ bindings: nativeBindings, bundledDir, userData, files: execution, env: hostEnv });
  const loaded = adapters?.bindings ?? nativeBindings;
  const managedOpenCode = await hasManagedOpenCode(loaded.launch, hostEnv);
  const bindings = bindDesktopRuntime({ runtime, readEnv, bindings: loaded, supportsRestrictedChat, managedOpenCode });
  return {
    hostEnv, bindings, scanAgents, setupEngines, dispose: () => runtime.dispose({}),
    execution, geminiTools: adapters?.geminiTools,
    readOpenCodeKey,
    readPath: () => readEnv().PATH,
    readLoginEnv: async () => Object.fromEntries(Object.entries(await readLoginShell({ baseEnv, readLogin }))
      .filter((entry): entry is [string, string] => entry[1] !== undefined)),
    isAgentInstalled: ({ id }: { id: string }) => {
      const def = bindings.defs.get({ id });
      return def !== null && Boolean(bindings.launch.resolve({ def }).launchPath);
    },
  };
}
