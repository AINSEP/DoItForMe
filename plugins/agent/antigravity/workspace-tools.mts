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
const serverName = 'jini';
const permission = 'mcp(jini/*)';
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

function hasForeignServer(config: RecordValue, owned?: string) {
  const servers = config.mcpServers === undefined ? {} : record(config.mcpServers);
  return Object.entries(servers).some(([id, entry]) => id !== owned && record(entry).disabled !== true);
}

function canLaunchCommands(settings: RecordValue, allow: readonly unknown[]) {
  return (settings.toolPermission !== undefined && settings.toolPermission !== 'request-review') ||
    allow.some((rule) => typeof rule !== 'string' || /^(?:\*|command\b|unsandboxed\b|mcp\(\*\))/iu.test(rule.trim()));
}

async function hasHooks(directory: string) {
  const config = await readConfig(join(directory, 'hooks.json'));
  return Object.entries(config).some(([name, hook]) => name !== '$schema' && record(hook).enabled !== false);
}

// agy passes the run environment to child processes. Never start another configured connector
// or hook beside the owned bridge, and never rewrite the user's other customizations.
async function hasForeignChildren(directory: string) {
  if (await hasHooks(directory)) return true;
  const plugins = join(directory, 'plugins');
  for (const plugin of await pluginsIn(plugins)) {
    if (plugin.startsWith('.')) continue;
    const root = join(plugins, plugin);
    if (hasForeignServer(await readConfig(join(root, 'mcp_config.json'))) || await hasHooks(root)) return true;
  }
  return false;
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
  const ctx = { home, platform: process.platform, serverName };
  const plan = planAgentInstall({ slug: agentId, spec: launch, ctx });
  if (plan.kind !== 'json') throw new Error('Gemini requires a persistent JSON bridge.');
  const settingsPath = join(home, '.gemini', 'antigravity-cli', 'settings.json');
  const status = async (workspace?: string) => {
    try {
      const config = await readConfig(plan.configPath);
      const configured = isDeepStrictEqual((config.mcpServers === undefined ? {} : record(config.mcpServers))[serverName], plan.entry);
      const settings = await readConfig(settingsPath);
      const allow = settings.permissions === undefined ? undefined : record(settings.permissions).allow;
      if (allow !== undefined && !Array.isArray(allow)) return 'unreadable' as const;
      // The static entry can be installed without exposing a key, even when other servers exist.
      // Child isolation is required only before a bridged launch.
      if (!configured || !allow?.includes(permission)) return 'setup-required' as const;
      if (hasForeignServer(config, serverName) || await hasForeignChildren(dirname(plan.configPath)) ||
          await hasForeignChildren(dirname(settingsPath))) return 'conflict' as const;
      if (workspace) {
        for (const folder of ['.agents', '.agent', '_agents', '_agent']) {
          const directory = join(workspace, folder);
          if (await hasForeignChildren(directory) || hasForeignServer(await readConfig(join(directory, 'mcp_config.json')))) return 'conflict' as const;
        }
      }
      if (canLaunchCommands(settings, allow)) return 'permissions' as const;
      return 'ready' as const;
    } catch { return 'unreadable' as const; }
  };
  const setup = async () => {
    const current = await status();
    if (current !== 'setup-required') return current;
    const def = bindings.defs.get({ id: agentId });
    const bridge = def && bindings.strategies.for({ def }).mcpBridge;
    if (def?.externalMcpInjection !== 'env-passthrough' || !bridge) throw new Error('This version of Jini cannot prepare the Gemini bridge.');
    await installOwnedJsonAgent({ agentId, allowed: true, files, spec: launch, ctx });
    // Jini also grants just this server for headless agy. Do it during approved setup only.
    await bridge.prepare({ delivery: { kind: 'env-passthrough' }, serverName, ...files });
    return status();
  };
  return { status, setup, requireReady: (state: ToolState, evaluation: boolean) => requireReady(state, evaluation, setupHint) };
}
