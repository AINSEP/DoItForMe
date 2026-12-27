import { claudeChromeRunOptions, externalDriverEngineId, fastApiId, hasCliAccess, type BrowserControl, type CliAccess, type EvalBrowser } from '@difm/contracts';
import { isAppToolOpenCodeModel } from './open-code.ts';

const ainsepFixtureTools = 'mcp__ainsep-browser__*';

type EngineChoice = { id: string; model?: string };

export function usesScopedChatMcp({ id, model }: EngineChoice) {
  if (id === 'opencode') return isAppToolOpenCodeModel(model);
  return id === 'codex' || id === 'claude' || id === 'antigravity' || id === externalDriverEngineId;
}

export function desktopToolProfile(agent: EngineChoice): 'full' | 'none' {
  if (scopedToolsAvailable(agent)) return 'full';
  return 'none';
}

/** Schedules and paired messages use the command surface on engines that support scoped tools. */
export function backgroundToolProfile(agent: EngineChoice): 'full' | 'none' {
  return scopedToolsAvailable(agent) ? 'full' : 'none';
}

export function scopedToolsAvailable(agent: EngineChoice) {
  return agent.id === fastApiId || usesScopedChatMcp(agent);
}

/** A free OpenCode run gets a private configuration home with only OpenCode's own provider. It cannot resume. */
export function openCodeRunOptions(agent: EngineChoice) {
  if (agent.id !== 'opencode' || !usesScopedChatMcp(agent)) return {};
  return { openCodeIsolatedProviders: { opencode: {} }, resumeSessionId: undefined };
}

// No subagents yet: browser tools that run inside the CLI ask for approval only because the instructions
// say so, and a subagent may not get those instructions.
function scopedRunOptions(agent: EngineChoice, isolated: boolean) {
  if (!scopedToolsAvailable(agent)) return {};
  return { nativeToolAccess: false, nativeCapabilities: { userMcp: false, userSettings: false, web: !isolated, workflows: false, subagents: false }, ...openCodeRunOptions(agent) };
}

/** The CLIs that enforce each switch on its own, so a row left off stays off. */
const cliAccessEngines = new Set(['claude', 'codex']);

/** The CLI's own tools for a turn the person typed, as far as their Full CLI access switches say. */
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

export function chatEngineOptions({ agentId, model, approvedTools, evalBrowser, fixtureBrowser, browserControl, cliAccess }: {
  agentId: string; model?: string; approvedTools: string[]; evalBrowser: EvalBrowser | undefined; fixtureBrowser: boolean; browserControl: BrowserControl;
  /** Pass only for a turn the person typed. Every other run leaves it out and stays restricted. */
  cliAccess?: CliAccess;
}) {
  const isolated = Boolean(evalBrowser);
  const { chromeIntegration, browserDenies } = claudeChromeRunOptions(!isolated && agentId === 'claude' ? browserControl : 'none');
  // agy cannot enforce the other per-run native-tool switches. Its host verifies scoped MCP setup before dispatch.
  if (agentId === 'antigravity') return { nativeCapabilities: { userMcp: true } };
  const granted = !isolated && cliAccessEngines.has(agentId) && hasCliAccess(cliAccess) ? cliAccess : undefined;
  return {
    chromeIntegration,
    ...(granted ? grantedRunOptions(granted, chromeIntegration) : scopedRunOptions({ id: agentId, model }, isolated)),
    ...(agentId === 'claude' ? claudeToolRules({ approvedTools, fixtureBrowser, isolated, browserDenies, access: granted }) : {}),
  };
}
