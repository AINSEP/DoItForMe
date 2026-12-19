import { createAgentRuntimeBindings, createNativeAgentRuntime, getRuntimeModelDiscoveryDeps, modelDiscoveryForDef, probeAgentModels, resolveAgentLaunch } from '@jini-ai/agent-runtime';
import { createAtomicWriterPort, createFileLockPort } from '@jini-ai/node-adapters/fs';
import { createProcessControlPort, nodeCommandShell, nodeSpawnPort } from '@jini-ai/node-adapters/process';
import { backupOriginalOnce, withFileLock, writeFileAtomicAsync, writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { readLoginShellEnvironment } from '@jini-ai/platform/child-environment';
import { listProcessSnapshots, stopProcesses, waitForProcessExit } from '@jini-ai/platform/process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { bindAgentScan, isProviderModel, desktopAgentDef, scanSetupEngines, type ScanAgents } from './desktop-agent-inventory.ts';
import { bindDesktopCliCapabilities } from './cli-capabilities.js';

import type { GeminiTools } from '@difm/contracts';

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
      if (def.id === 'opencode' && !isProviderModel(context.model)) throw new Error('Choose a configured OpenCode model.');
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

function bindDesktopRuntime({ runtime, readEnv, bindings, usesScopedChatMcp }: { runtime: NativeRuntime; readEnv: () => NodeJS.ProcessEnv; bindings: RuntimeBindings; usesScopedChatMcp: (input: { id: string }) => boolean }) {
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
        return def && id === 'codex' && usesScopedChatMcp({ id }) && !def.mcpIsolation
          ? { ...def, mcpIsolation: { perRun: 'DIFM staged Codex home', isolatedArgs: codexIsolatedArgs } }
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

// Matches JSON strings first so their contents are never mistaken for comments or trailing commas.
const jsoncComment = /("(?:\\.|[^"\\])*")|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//gu;
const jsoncTrailingComma = /("(?:\\.|[^"\\])*")|,(\s*[}\]])/gu;

function withoutJsonc(source: string) {
  // Comments are whitespace, so a trailing comma before a comment becomes a plain trailing comma.
  const withoutComments = source.replace(jsoncComment, (match, string: string | undefined) => string ?? ' ');
  return withoutComments.replace(jsoncTrailingComma, (match, string: string | undefined, close: string | undefined) => string ?? close ?? match);
}

async function readText(file: string) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error) return undefined;
    throw error;
  }
}

function objectKeys(value: unknown) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : [];
}

async function providerIdsFrom(file: string, providers: (text: string) => unknown) {
  try {
    const text = await readText(file);
    return text === undefined ? [] : objectKeys(providers(text));
  } catch (error) {
    // A malformed file must not erase providers read from the other sources.
    if (error instanceof SyntaxError) return [];
    throw error;
  }
}

// Only provider IDs leave this adapter. Never expose credential values or parse errors to the picker.
export async function openCodeProviderIds(env: NodeJS.ProcessEnv) {
  const home = env.HOME || homedir();
  const data = env.XDG_DATA_HOME || join(home, '.local', 'share');
  const config = env.XDG_CONFIG_HOME || join(home, '.config');
  const [authIds, configIds] = await Promise.all([
    providerIdsFrom(join(data, 'opencode', 'auth.json'), (text) => JSON.parse(text)),
    Promise.all(['opencode.json', 'opencode.jsonc'].map((name) =>
      providerIdsFrom(join(config, 'opencode', name), (text) => JSON.parse(withoutJsonc(text))?.provider))),
  ]);
  return [...new Set([...authIds, ...configIds.flat()])];
}

function bindInventory({ runtime, readEnv }: { runtime: NativeRuntime; readEnv: () => Promise<NodeJS.ProcessEnv> }) {
  let env = runtime.hostEnv;
  let reading: Promise<NodeJS.ProcessEnv> | undefined;
  const refreshEnv = () => reading ??= readEnv().then((next) => (env = next)).finally(() => { reading = undefined; });
  const scan = bindAgentScan({
    providers: () => openCodeProviderIds(env),
    resolveLaunch: (required) => resolveAgentLaunch(required, { env, state: runtime.state }),
    probeModels: (required, optional) => probeAgentModels(required, { env, state: runtime.state, force: optional?.force }),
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
      return scanSetupEngines({ env: snapshot, engineId, resolveLaunch: (required) => resolveAgentLaunch(required, { env: snapshot, state: runtime.state }) });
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
  readPath: () => string | undefined;
  isAgentInstalled: (input: { id: string }) => boolean;
}

export async function createDesktopAgentRuntime({ baseEnv, bundledDir, userData, usesScopedChatMcp, loadEngines }: { baseEnv: NodeJS.ProcessEnv; bundledDir?: string; userData?: string; usesScopedChatMcp: (input: { id: string }) => boolean; loadEngines?: BundledEngineLoader }, {
  readLogin = readLoginShellEnvironment,
}: { readLogin?: ReadLogin } = {}): Promise<DesktopAgentRuntime> {
  const explicitPath = baseEnv['DIFM_AGENT_PATH'];
  const loginEnv = (): Promise<NodeJS.ProcessEnv> => explicitPath ? Promise.resolve({ ...baseEnv, PATH: explicitPath }) : readAgentEnv({ baseEnv, readLogin });
  const hostEnv = await loginEnv();
  // A fresh staged home builds its own SQLite index before emitting stdout.
  // Scope that scan to DIFM rollouts. The native login is still owned by Codex.
  const runtime = createNativeAgentRuntime({ env: hostEnv }, { codex: { disablePlugins: true },
    appDataDir: userData });
  const { readEnv, scanAgents, setupEngines } = bindInventory({ runtime, readEnv: loginEnv });
  const execution = bindDesktopExecution({ env: hostEnv });
  const nativeBindings = createAgentRuntimeBindings({ runtime });
  const adapters = await loadEngines?.({ bindings: nativeBindings, bundledDir, userData, files: execution, env: hostEnv });
  const bindings = bindDesktopRuntime({ runtime, readEnv, bindings: adapters?.bindings ?? nativeBindings, usesScopedChatMcp });
  return {
    hostEnv, bindings, scanAgents, setupEngines, dispose: () => runtime.dispose({}),
    execution, geminiTools: adapters?.geminiTools,
    readPath: () => readEnv().PATH,
    isAgentInstalled: ({ id }: { id: string }) => {
      const def = bindings.defs.get({ id });
      return def !== null && Boolean(bindings.launch.resolve({ def }).launchPath);
    },
  };
}
