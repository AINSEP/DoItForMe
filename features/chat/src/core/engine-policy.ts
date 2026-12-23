import { claudeChromeRunOptions, externalDriverEngineId, fastApiId, type BrowserControl, type EvalBrowser } from '@difm/contracts';

const ainsepFixtureTools = 'mcp__ainsep-browser__*';

export function usesScopedChatMcp({ id }: { id: string }) {
  return id === 'codex' || id === 'claude' || id === 'antigravity' || id === externalDriverEngineId;
}

export function desktopToolProfile(agent: { id: string }): 'full' | 'none' {
  if (scopedToolsAvailable(agent)) return 'full';
  return 'none';
}

/** Schedules and paired messages use the command surface on engines that support scoped tools. */
export function backgroundToolProfile(agent: { id: string }): 'full' | 'none' {
  return scopedToolsAvailable(agent) ? 'full' : 'none';
}

export function scopedToolsAvailable({ id }: { id: string }) {
  return id === fastApiId || usesScopedChatMcp({ id });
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

export function chatEngineOptions({ agentId, approvedTools, evalBrowser, fixtureBrowser, browserControl }: {
  agentId: string; approvedTools: string[]; evalBrowser: EvalBrowser | undefined; fixtureBrowser: boolean; browserControl: BrowserControl;
}) {
  const isolated = Boolean(evalBrowser);
  const { chromeIntegration, browserDenies } = claudeChromeRunOptions(!isolated && agentId === 'claude' ? browserControl : 'none');
  // agy cannot enforce the other per-run native-tool switches. Its host verifies scoped MCP setup before dispatch.
  if (agentId === 'antigravity') return { nativeCapabilities: { userMcp: true } };
  return {
    chromeIntegration,
    // No subagents yet: browser tools that run inside the CLI ask for approval only because the instructions
    // say so, and a subagent may not get those instructions.
    ...(scopedToolsAvailable({ id: agentId }) ? { nativeToolAccess: false, nativeCapabilities: { userMcp: false, userSettings: false, web: !isolated, workflows: false, subagents: false } } : {}),
    ...(agentId === 'claude' ? claudeToolRules({ approvedTools, fixtureBrowser, isolated, browserDenies }) : {}),
  };
}
