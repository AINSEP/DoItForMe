import { randomUUID } from 'node:crypto';
import type { ChatAgentPluginsEvent } from '../contracts/bridge.ts';
import type { ChatAgUiApprovals } from './chat-ag-ui-approvals.ts';
import type { ChatAgUiTurn } from './chat-ag-ui-turn.ts';
import type { AutoPluginTurn } from './plugins/auto-plugin-runs.ts';

export type ChatAgentPluginTurn = AutoPluginTurn & { usageEvents: () => ChatAgentPluginsEvent[] };

/**
 * Per-turn Agent Plugin ports for an app chat. Ask mode uses the existing in-chat confirmation card.
 * Usage goes on the run stream as Jini's `agent_plugins` extension event, which ChatPane shows as the "Using:" strip;
 * the latest one is also saved with the reply so the strip survives a reload.
 */
export function chatAgentPluginTurn({ turn, approvals, signal }: { turn: ChatAgUiTurn; approvals?: ChatAgUiApprovals; signal: AbortSignal }): ChatAgentPluginTurn {
  let latest: ChatAgentPluginsEvent | undefined;
  return {
    turnId: randomUUID(), signal,
    ...(approvals ? { ask: ({ matches, signal: asked }) => approvals.request({ turn, signal: AbortSignal.any([asked, signal]),
      title: 'Use Agent Plugin guidance?',
      message: 'Load guidance from the matching Agent Plugins for this reply? Decline to answer without it.',
      detail: matches.map(({ name, why }) => `${name}: ${why}`).join('\n') }) } : {}),
    usage: (usage) => {
      if (!usage.plugins.length) return;
      latest = { kind: 'ext', name: 'agent_plugins', data: usage };
      turn.project(latest);
    },
    notice: (text) => { if (text) turn.project({ kind: 'text', text: text + '\n\n' }); },
    usageEvents: () => latest ? [latest] : [],
  };
}
