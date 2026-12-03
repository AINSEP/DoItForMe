import { projectAgentPluginSearchPage } from '@jini-ai/agent-plugins/lifecycle';
import { ToolInputError, type ToolExecutionContext, type ToolRegistration } from '@jini-ai/core';
import type { PrepareToolGuidance } from '@jini-ai/core/contracts/site/daemon';
import { z } from 'zod';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import type { DesktopAutoPlugins } from './auto-plugin-runs.ts';
import { describeLoaded } from './auto-plugin-report.ts';

type ScopeOf = (input: { runId: string }) => DesktopRunScope | null;
const policy: ToolRegistration['policy'] = {
  authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny',
};
const searchInput = z.strictObject({ query: z.string().max(240).optional(), offset: z.number().int().min(0).max(500).optional(), limit: z.number().int().min(1).max(20).optional() });

/** The daemon starts runs after the turn plan, so automatic guidance is keyed by the turn id kept in the run scope. */
export function pluginTurnId(scopeOf: ScopeOf, runId: string) {
  return scopeOf({ runId })?.agentPlugins?.turnId ?? runId;
}

function remapped(context: ToolExecutionContext, scopeOf: ScopeOf): ToolExecutionContext {
  return { ...context, run: { ...context.run, id: pluginTurnId(scopeOf, context.run.id) } };
}

export function buildAutoPluginTools({ auto, scopeOf }: { auto: DesktopAutoPlugins; scopeOf: ScopeOf }): ToolRegistration[] {
  const load = auto.loadRegistration;
  return [
    { ...load, policy, handler: (context, options) => load.handler(remapped(context, scopeOf), options) },
    {
      descriptor: { id: 'search_agent_plugin_local', readOnly: true, inputSchema: z.toJSONSchema(searchInput),
        description: 'Search installed Agent Plugins by what they help with. Returns paged matches with ids to load with plugin.load. An empty query lists every installed plugin.' },
      policy,
      handler: async ({ input }) => {
        const parsed = searchInput.safeParse(input);
        if (!parsed.success) throw new ToolInputError({ message: 'Pass an optional query, offset and limit.' });
        const { query = '', offset = 0, limit = 10 } = parsed.data;
        const candidates = await auto.list();
        const matches = query.trim() ? auto.rank({ query, candidates, limit: candidates.length }) : candidates;
        return projectAgentPluginSearchPage({ candidates: matches, offset, limit, totalInstalled: candidates.length });
      },
    },
  ];
}

/** Capability backstop for commands and direct tools: Jini's prepareGuidance under the turn's id. */
export function bindCapabilityGuidance({ auto, scopeOf }: { auto: DesktopAutoPlugins; scopeOf: ScopeOf }) {
  const forTool: PrepareToolGuidance = (input) => auto.prepareGuidance({ ...input, run: { ...input.run, id: pluginTurnId(scopeOf, input.run.id) } });
  const forCommand = ({ runId, command, capabilities, signal }: { runId: string; command: string; capabilities: readonly string[]; signal?: AbortSignal }) =>
    forTool({ principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: runId }, signal: signal ?? new AbortController().signal,
      tool: { id: command, description: command, inputSchema: {}, metadata: { guidanceCapabilities: capabilities } } });
  return { forTool, forCommand };
}

type Activity = { begin: (input: { runId: string; principal: string; agent: string; tool: string; source: 'command'; input: unknown }) => string;
  finish: (id: string, outcome: 'completed', durationMs: number) => void };

/** Turn guidance for the chat plan, with one Activity row naming what was auto-loaded and why. */
export function bindTurnGuidance({ auto, activity }: { auto: DesktopAutoPlugins; activity: Activity }) {
  return ({ scope, query, agentId }: { scope: DesktopRunScope; query: string; agentId: string }) => {
    const turn = scope.agentPlugins;
    const conversationId = scope.libraryChatId;
    if (!turn || !conversationId) return Promise.resolve('');
    return auto.guidanceForTurn({ conversationId, query, signal: turn.signal ?? new AbortController().signal, turn: { ...turn, report: (loaded) => {
      const id = activity.begin({ runId: turn.turnId, principal: 'desktop-operator', agent: agentId, source: 'command',
        tool: `agent-plugin ${describeLoaded(loaded)}`, input: { plugins: loaded.plugins.map(({ id: pluginId }) => pluginId), variant: loaded.variant } });
      activity.finish(id, 'completed', 0);
      turn.report?.(loaded);
    } } });
  };
}
