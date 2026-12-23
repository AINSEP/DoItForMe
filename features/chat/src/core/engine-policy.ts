import { claudeChromeRunOptions, externalDriverEngineId, fastApiId, type BrowserControl, type EvalBrowser } from '@difm/contracts';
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

function claudeToolRules({ approvedTools, fixtureBrowser, isolated, browserDenies }: {
  approvedTools: string[]; fixtureBrowser: boolean; isolated: boolean; browserDenies: string[];
}) {
  const isolationDenies = ['WebSearch', 'Computer', ...(!fixtureBrowser ? [ainsepFixtureTools] : [])];
  return {
    allowedTools: [...approvedTools, ...(fixtureBrowser ? [ainsepFixtureTools] : [])],
    disallowedTools: ['WebFetch', ...browserDenies, ...(isolated ? isolationDenies : [])],
  };
}

export function chatEngineOptions({ agentId, model, approvedTools, evalBrowser, fixtureBrowser, browserControl }: {
  agentId: string; model?: string; approvedTools: string[]; evalBrowser: EvalBrowser | undefined; fixtureBrowser: boolean; browserControl: BrowserControl;
}) {
  const isolated = Boolean(evalBrowser);
  const { chromeIntegration, browserDenies } = claudeChromeRunOptions(!isolated && agentId === 'claude' ? browserControl : 'none');
  // agy cannot enforce the other per-run native-tool switches. Its host verifies scoped MCP setup before dispatch.
  if (agentId === 'antigravity') return { nativeCapabilities: { userMcp: true } };
  return {
    chromeIntegration,
    ...scopedRunOptions({ id: agentId, model }, isolated),
    ...(agentId === 'claude' ? claudeToolRules({ approvedTools, fixtureBrowser, isolated, browserDenies }) : {}),
  };
}
