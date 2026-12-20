import { bindJiniPluginLoader } from '../plugin-load.ts';
import { chatRun, command, jsonOutput } from '../commands.ts';
import { projectAgentPluginSearchPage } from '@jini-ai/agent-plugins/lifecycle';
import type { ToolExecutionContext } from '@jini-ai/core';
import type { PrepareToolGuidance } from '@jini-ai/core/contracts/site/daemon';
import { z } from 'zod';
import type { ChatScopeReader, PluginDiscoveryGrant } from '@difm/contracts';
import type { AutoPluginTurn, DesktopAutoPlugins } from '../../adapters/plugins/auto-plugin-runs.ts';
import { describeLoaded } from '../../adapters/plugins/auto-plugin-report.ts';

type ScopeOf = ChatScopeReader<Pick<PluginDiscoveryGrant, 'agentPlugins'>>;
const searchInput = z.strictObject({ query: z.string().max(240).optional(), offset: z.number().int().min(0).max(500).optional(), limit: z.number().int().min(1).max(20).optional() });

/** The daemon starts runs after the turn plan, so automatic guidance is keyed by the turn id kept in the run scope. */
export function pluginTurnId(scopeOf: ScopeOf, runId: string) {
  return scopeOf({ runId })?.agentPlugins?.turnId ?? runId;
}

function remapped(context: ToolExecutionContext, scopeOf: ScopeOf): ToolExecutionContext {
  return { ...context, run: { ...context.run, id: pluginTurnId(scopeOf, context.run.id) } };
}

export function buildAutoPluginTools({ auto, scopeOf }: { auto: DesktopAutoPlugins; scopeOf: ScopeOf }) {
  return [
    bindJiniPluginLoader(auto.loadRegistration, (context) => remapped(context, scopeOf)),
    command({
      id: 'plugin.searchLocal', risk: 'read', input: searchInput, output: jsonOutput,
      description: 'Search locally installed Agent Plugins by capability or task description, returning paged matches for plugin.load.\nUse when: finding installed Agent Plugin IDs relevant to the current chat turn (or listing all installed Agent Plugins with an empty query).\nDon\'t use when: loading an Agent Plugin’s guidance into the turn — use plugin.load instead; browsing uninstalled catalog plugins — use plugin.search instead; or listing setup status for all plugins — use plugin.list instead.\nArguments: Optional query (up to 240 chars; omit or "" to list all installed Agent Plugins), optional offset (0-500, default 0), and optional limit (1-20, default 10).\nReturns: Paged Agent Plugin search result (items with plugin ids, paging info, and totalInstalled).\nSide effects: None; read-only.\nFails when: Called outside a chat run or input fails validation (INPUT), or command is unavailable (UNAVAILABLE).\nKeywords: search local plugins, find agent plugins, list task guidance. Examples: "Find installed agent plugins that help with slide design"; "List all agent plugins installed locally."',
      apply: async ({ query = '', offset = 0, limit = 10 }, caller) => {
        chatRun(caller);
        const candidates = await auto.list();
        const matches = query.trim() ? auto.rank({ query, candidates, limit: candidates.length }) : candidates;
        return projectAgentPluginSearchPage({ candidates: matches, offset, limit, totalInstalled: candidates.length });
      },
    }),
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
  return ({ scope, query, agentId }: { scope: { agentPlugins?: AutoPluginTurn; libraryChatId?: string }; query: string; agentId: string }) => {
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
