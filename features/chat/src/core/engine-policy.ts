import { fastApiId, type EvalBrowser } from '@difm/contracts';

const chromeTools = 'mcp__claude-in-chrome__*';
const ainsepFixtureTools = 'mcp__ainsep-browser__*';

export function usesScopedChatMcp({ id }: { id: string }) {
  return id === 'codex' || id === 'claude' || id === 'antigravity';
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

export function chatEngineOptions({ agentId, approvedTools, evalBrowser, fixtureBrowser }: {
  agentId: string; approvedTools: string[]; evalBrowser: EvalBrowser | undefined; fixtureBrowser: boolean;
}) {
  const isolated = Boolean(evalBrowser);
  // agy cannot enforce the other per-run native-tool switches. Its host verifies scoped MCP setup before dispatch.
  if (agentId === 'antigravity') return { nativeCapabilities: { userMcp: true } };
  return {
    chromeIntegration: false,
    ...(scopedToolsAvailable({ id: agentId }) ? { nativeToolAccess: false, nativeCapabilities: { userMcp: false, userSettings: false, web: !isolated, workflows: false } } : {}),
    ...(agentId === 'claude' ? {
      allowedTools: [...approvedTools, ...(fixtureBrowser ? [ainsepFixtureTools] : [])],
      disallowedTools: ['WebFetch', chromeTools, ...(isolated ? ['WebSearch', 'Computer', ...(!fixtureBrowser ? [ainsepFixtureTools] : [])] : [])],
    } : {}),
  };
}
