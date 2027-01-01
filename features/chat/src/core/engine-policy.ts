import { claudeChromeRunOptions, cliAccessKeys, externalDriverEngineId, fastApiId, hasCliAccess, type BrowserControl, type CliAccess, type EvalBrowser } from '@difm/contracts';
import { isIsolatedOpenCodeModel } from './open-code.ts';

const ainsepFixtureTools = 'mcp__ainsep-browser__*';

type EngineChoice = { id: string; model?: string };

export function usesChatBridge({ id }: EngineChoice) {
  return id === 'opencode' || id === 'codex' || id === 'claude' || id === 'antigravity' || id === externalDriverEngineId;
}

export function runsIsolatedOpenCode({ id, model }: EngineChoice) {
  return id === 'opencode' && isIsolatedOpenCodeModel(model);
}

export function supportsRestrictedChat(agent: EngineChoice) {
  return agent.id === 'opencode' ? runsIsolatedOpenCode(agent) : usesChatBridge(agent);
}

export function desktopToolProfile(agent: EngineChoice): 'full' | 'none' {
  if (scopedToolsAvailable(agent)) return 'full';
  return 'none';
}

/** Schedules and paired messages use the command surface on engines that support scoped tools. */
export function backgroundToolProfile(agent: EngineChoice): 'full' | 'none' {
  return agent.id === fastApiId || supportsRestrictedChat(agent) ? 'full' : 'none';
}

export function scopedToolsAvailable(agent: EngineChoice) {
  return agent.id === fastApiId || usesChatBridge(agent);
}

/** A free OpenCode run gets a private configuration home with only OpenCode's own provider. It cannot resume. */
export function openCodeRunOptions(agent: EngineChoice) {
  if (!agent.model || !runsIsolatedOpenCode(agent)) return {};
  // The private home has no catalog cache. Declare the picked model in Jini's provider config
  // so both the launch probe and the turn see it without sharing the person's config or cache.
  const name = agent.model.slice('opencode/'.length);
  return { openCodeIsolatedProviders: { opencode: { models: { [name]: { name } } } }, resumeSessionId: undefined };
}

// No subagents yet: browser tools that run inside the CLI ask for approval only because the instructions
// say so, and a subagent may not get those instructions.
function scopedRunOptions(agent: EngineChoice, isolated: boolean) {
  if (!scopedToolsAvailable(agent) || usesOwnOpenCodeSetup(agent)) return {};
  return { nativeToolAccess: false, nativeCapabilities: { userMcp: false, userSettings: false, web: !isolated, workflows: false, subagents: false }, ...openCodeRunOptions(agent) };
}

/** An OpenCode model that runs in the person's own OpenCode setup, without the app's private configuration. */
export function usesOwnOpenCodeSetup(agent: EngineChoice) {
  return agent.id === 'opencode' && !runsIsolatedOpenCode(agent);
}

/** Jini's answer to the switches is the only limit on such a run, so every switch is always named: it starts
 *  with all of them on and Jini refuses it otherwise. With no switches to read (a helper or an eval) it is
 *  refused too. Leaving the options out would run it with no limit at all. */
function ownOpenCodeRunOptions(access: CliAccess | undefined) {
  const nativeCapabilities = Object.fromEntries(cliAccessKeys.map((key) => [key, access?.[key] === true]));
  if (!access) return { chromeIntegration: false, nativeToolAccess: false, nativeCapabilities };
  return { chromeIntegration: false, permissionMode: 'bypass' as const, nativeToolAccess: true, cliParity: true, nativeCapabilities };
}

/** The CLIs that enforce each switch on its own, so a row left off stays off. */
const cliAccessEngines = new Set(['claude', 'codex']);

/** The CLI's own tools for an agent run, as far as their Full CLI access switches say. */
function grantedRunOptions(access: CliAccess, chromeIntegration: boolean) {
  const on = (key: keyof CliAccess) => access[key] === true;
  return { permissionMode: 'bypass' as const, nativeToolAccess: true, cliParity: true, nativeCapabilities: {
    shell: on('shell'), fileWrite: on('fileWrite'), workflows: on('workflows'), userSettings: on('userSettings'),
    // Search is on in every chat; the web row adds fetching.
    web: true, userMcp: on('userMcp'), loginEnvironment: on('loginEnvironment'),
    // Browser tools inside the CLI ask for approval only because the instructions say so; a subagent may not get them.
    subagents: on('subagents') && !chromeIntegration,
  } };
}

/** Claude tools Jini's switch lists do not name: a turn with CLI access would otherwise run them unasked. */
function unlistedDenies(access: CliAccess) {
  // Artifact publishes a page, and posting needs an approval card. The rest run commands, as the shell row does.
  return ['Artifact', ...(access.shell ? [] : ['Monitor', 'PowerShell', 'REPL'])];
}

function claudeToolRules({ approvedTools, fixtureBrowser, isolated, browserDenies, access }: {
  approvedTools: string[]; fixtureBrowser: boolean; isolated: boolean; browserDenies: string[]; access: CliAccess | undefined;
}) {
  const isolationDenies = ['WebSearch', 'Computer', ...(!fixtureBrowser ? [ainsepFixtureTools] : [])];
  return {
    allowedTools: [...approvedTools, ...(fixtureBrowser ? [ainsepFixtureTools] : [])],
    disallowedTools: [...(access?.web ? [] : ['WebFetch']), ...(access ? unlistedDenies(access) : []), ...browserDenies, ...(isolated ? isolationDenies : [])],
  };
}

/** OpenCode follows the person's switches only outside its private setup. */
function nativeToolPolicy(agent: EngineChoice, access: CliAccess | undefined) {
  // agy cannot enforce the other per-run native-tool switches. Its host verifies scoped MCP setup before dispatch.
  if (agent.id === 'antigravity') return { nativeCapabilities: { userMcp: true } };
  return usesOwnOpenCodeSetup(agent) ? ownOpenCodeRunOptions(access) : undefined;
}

export function chatEngineOptions({ agentId, model, approvedTools, evalBrowser, fixtureBrowser, browserControl, cliAccess }: {
  agentId: string; model?: string; approvedTools: string[]; evalBrowser: EvalBrowser | undefined; fixtureBrowser: boolean; browserControl: BrowserControl;
  /** The run's Full CLI access switches. A run that leaves them out stays restricted. */
  cliAccess?: CliAccess;
}) {
  const isolated = Boolean(evalBrowser);
  const { chromeIntegration, browserDenies } = claudeChromeRunOptions(!isolated && agentId === 'claude' ? browserControl : 'none');
  const fixed = nativeToolPolicy({ id: agentId, model }, isolated ? undefined : cliAccess);
  if (fixed) return fixed;
  const granted = !isolated && cliAccessEngines.has(agentId) && hasCliAccess(cliAccess) ? cliAccess : undefined;
  return {
    chromeIntegration,
    ...(granted ? grantedRunOptions(granted, chromeIntegration) : scopedRunOptions({ id: agentId, model }, isolated)),
    ...(agentId === 'claude' ? claudeToolRules({ approvedTools, fixtureBrowser, isolated, browserDenies, access: granted }) : {}),
  };
}
