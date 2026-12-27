import { lstat, readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { createAgentRuntimeBindings } from '@jini-ai/agent-runtime';
import type { installOwnedJsonAgent, planAgentInstall, McpLaunchSpec } from '@jini-ai/mcp';

type Bindings = ReturnType<typeof createAgentRuntimeBindings>;
type Strategies = ReturnType<Bindings['strategies']['for']>;
type PrepareBridge = Parameters<NonNullable<Strategies['mcpBridge']>['prepare']>[0];
type Files = Pick<PrepareBridge, 'fileLock' | 'writer'>;
const agentId = 'antigravity';
// `jini` is Jini's usual name; `difm` is ours for when another program already holds it.
const serverNames = ['jini', 'difm'] as const;
type ServerName = typeof serverNames[number];
type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  return value as RecordValue;
}

function missing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

async function readConfig(path: string): Promise<RecordValue> {
  try {
    if (!(await lstat(path)).isFile()) throw new Error('Expected a regular config file.');
    return record(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if (missing(error)) return {};
    throw error;
  }
}

async function pluginsIn(path: string) {
  try {
    return (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink()).map(({ name }) => name);
  } catch (error) {
    if (missing(error)) return [];
    throw error;
  }
}

function foreignServers(config: RecordValue, owned?: string) {
  const servers = config.mcpServers === undefined ? {} : record(config.mcpServers);
  return Object.entries(servers).filter(([id, entry]) => id !== owned && record(entry).disabled !== true).map(([id]) => id);
}

function canLaunchCommands(settings: RecordValue, allow: readonly unknown[]) {
  return (settings.toolPermission !== undefined && settings.toolPermission !== 'request-review') ||
    allow.some((rule) => typeof rule !== 'string' || /^(?:\*|command\b|unsandboxed\b|mcp\(\*\))/iu.test(rule.trim()));
}

async function hookNames(directory: string) {
  const config = await readConfig(join(directory, 'hooks.json'));
  return Object.entries(config).filter(([name, hook]) => name !== '$schema' && record(hook).enabled !== false).map(([name]) => name);
}

// agy passes the run environment to child processes. Never start another configured connector
// or hook beside the owned bridge, and never rewrite the user's other customizations.
async function foreignChildren(directory: string) {
  const names = await hookNames(directory);
  const plugins = join(directory, 'plugins');
  for (const plugin of await pluginsIn(plugins)) {
    if (plugin.startsWith('.')) continue;
    const root = join(plugins, plugin);
    names.push(...foreignServers(await readConfig(join(root, 'mcp_config.json'))), ...await hookNames(root));
  }
  return names;
}

async function workspaceChildren(workspace: string) {
  const names: string[] = [];
  for (const folder of ['.agents', '.agent', '_agents', '_agent']) {
    const directory = join(workspace, folder);
    names.push(...await foreignChildren(directory), ...foreignServers(await readConfig(join(directory, 'mcp_config.json'))));
  }
  return names;
}

// The end of this app's own connector path: packaged, or a checkout of this repository. A folder that
// merely has the app's name in it belongs to someone else.
const ownInstall = new RegExp(String.raw`/(?:Do It For Me\.app/Contents/Resources/app\.asar(?:\.unpacked)?|(?:Do It For Me|difm-desktop)/resources/app\.asar(?:\.unpacked)?|DoItForMe(?:/apps/desktop)?)` +
  String.raw`/node_modules/(?:\.pnpm/[^/]+/node_modules/)?@jini-ai/mcp/dist/bin/serve\.js$`, 'iu');

/** This app's own entry, perhaps from an earlier install path. Another Jini app's bridge is not ours. */
function ownEntry(entry: unknown, script: string | undefined) {
  if (!entry || typeof entry !== 'object') return false;
  const { args } = entry as { args?: unknown };
  return Array.isArray(args) && args.some((part) => typeof part === 'string' &&
    (part === script || ownInstall.test(part.replaceAll('\\', '/'))));
}

/** The name holding our entry, else the first free one. Another program's entry is never taken. */
function pickName(config: RecordValue, script: string | undefined): ServerName | undefined {
  const servers = config.mcpServers === undefined ? {} : record(config.mcpServers);
  return serverNames.find((name) => ownEntry(servers[name], script)) ?? serverNames.find((name) => !Object.hasOwn(servers, name));
}

/** Jini grants agy the `jini` server before each run; the grant has to name the server we installed. */
function bindOwnServerName(bindings: Bindings, ownName: () => Promise<ServerName>): Bindings {
  const { strategies } = bindings;
  return { ...bindings, strategies: { ...strategies, for: (input) => {
    const found = strategies.for(input);
    const bridge = found.mcpBridge;
    if (input.def.id !== agentId || !bridge) return found;
    return { ...found, mcpBridge: { ...bridge, prepare: async (required) => bridge.prepare({ ...required, serverName: await ownName() }) } };
  } } };
}

type ToolState = 'ready' | 'setup-required' | 'conflict' | 'permissions' | 'unreadable';

const refusals = {
  conflict: 'Disable other Antigravity MCP servers and hooks before using Do It For Me tools with Gemini.',
  permissions: 'Set Antigravity tool permissions to Request Review and remove automatic command grants before using Gemini with Do It For Me.',
  unreadable: 'Do It For Me could not read the Antigravity tool settings. Check the Antigravity config and try again.',
};

function requireReady(state: ToolState, evaluation: boolean, setupHint: string) {
  if (state === 'ready') return;
  const setup = evaluation ? 'Gemini tools are not set up. ' + setupHint
    : 'Gemini tools are not set up. Approve “Let Gemini use Do It For Me tools” in chat or Settings → AI agent.';
  // The chat shows a message with this code as written (geminiToolsSetupCode in the app's contracts).
  throw Object.assign(new Error(state === 'setup-required' ? setup : refusals[state]), { code: 'GEMINI_TOOLS_SETUP' });
}

export function bindAntigravityTools({ home, launch, files, bindings, mcpInstaller, setupHint }: {
  home: string; setupHint: string; launch: McpLaunchSpec; files: Files; bindings: Bindings;
  mcpInstaller: { installOwnedJsonAgent: typeof installOwnedJsonAgent; planAgentInstall: typeof planAgentInstall };
}) {
  const { installOwnedJsonAgent, planAgentInstall } = mcpInstaller;
  const planFor = (serverName: ServerName) => {
    const ctx = { home, platform: process.platform, serverName };
    const plan = planAgentInstall({ slug: agentId, spec: launch, ctx });
    if (plan.kind !== 'json') throw new Error('Gemini requires a persistent JSON bridge.');
    return { ctx, plan };
  };
  const configPath = planFor('jini').plan.configPath;
  const settingsPath = join(home, '.gemini', 'antigravity-cli', 'settings.json');
  const script = launch.args[0];
  const ownName = async () => pickName(await readConfig(configPath), script) ?? 'difm';
  const blocking = async (config: RecordValue, serverName: ServerName | undefined, workspace?: string) => [
    // With no name free, the two holding ours are what is in the way.
    ...(serverName ? foreignServers(config, serverName) : [...serverNames]), ...await foreignChildren(dirname(configPath)),
    ...await foreignChildren(dirname(settingsPath)), ...(workspace ? await workspaceChildren(workspace) : [])];
  const readState = async (workspace?: string): Promise<ToolState> => {
    const config = await readConfig(configPath);
    const serverName = pickName(config, script);
    if (!serverName) return 'conflict';
    const configured = isDeepStrictEqual((config.mcpServers === undefined ? {} : record(config.mcpServers))[serverName], planFor(serverName).plan.entry);
    const settings = await readConfig(settingsPath);
    const allow = settings.permissions === undefined ? undefined : record(settings.permissions).allow;
    if (allow !== undefined && !Array.isArray(allow)) return 'unreadable';
    // The static entry can be installed without exposing a key, even when other servers exist.
    // Child isolation is required only before a bridged launch.
    if (!configured || !allow?.includes(`mcp(${serverName}/*)`)) return 'setup-required';
    if ((await blocking(config, serverName, workspace)).length) return 'conflict';
    return canLaunchCommands(settings, allow) ? 'permissions' : 'ready';
  };
  const status = async (workspace?: string) => {
    try { return await readState(workspace); }
    catch { return 'unreadable' as const; }
  };
  /** Names only: a server's command, path and settings stay in Antigravity's files. */
  const blockers = async () => {
    const config = await readConfig(configPath);
    return [...new Set(await blocking(config, pickName(config, script)))];
  };
  const setup = async () => {
    const current = await status();
    if (current !== 'setup-required') return current;
    const def = bindings.defs.get({ id: agentId });
    const bridge = def && bindings.strategies.for({ def }).mcpBridge;
    if (def?.externalMcpInjection !== 'env-passthrough' || !bridge) throw new Error('This version of Jini cannot prepare the Gemini bridge.');
    const serverName = await ownName();
    await installOwnedJsonAgent({ agentId, allowed: true, files, spec: launch, ctx: planFor(serverName).ctx });
    // Jini also grants just this server for headless agy. Do it during approved setup only.
    await bridge.prepare({ delivery: { kind: 'env-passthrough' }, serverName, ...files });
    return status();
  };
  return { status, blockers, setup, requireReady: (state: ToolState, evaluation: boolean) => requireReady(state, evaluation, setupHint),
    bindBridge: (target: Bindings) => bindOwnServerName(target, ownName) };
}
