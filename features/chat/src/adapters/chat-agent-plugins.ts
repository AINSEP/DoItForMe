import { randomUUID } from 'node:crypto';
import type { ChatAgentPluginsEvent, ChatPluginTurnSlot } from '@difm/contracts';
import type { AskChatApproval } from '@difm/contracts';
import type { ChatAgUiTurn } from './chat-ag-ui-turn.ts';

export type ChatAgentPluginTurn = ChatPluginTurnSlot & { usageEvents: () => ChatAgentPluginsEvent[] };

/**
 * Per-turn Agent Plugin ports for an app chat. Ask mode uses the existing in-chat confirmation card.
 * Usage goes on the run stream as Jini's `agent_plugins` extension event, which ChatPane shows as the "Using:" strip;
 * the latest one is also saved with the reply so the strip survives a reload.
 */
export function chatAgentPluginTurn({ turn, ask, signal }: { turn: Pick<ChatAgUiTurn, 'project'>; ask?: AskChatApproval; signal: AbortSignal }): ChatAgentPluginTurn {
  let latest: ChatAgentPluginsEvent | undefined;
  return {
    turnId: randomUUID(), signal,
    ...(ask ? { ask: ({ matches, signal: asked }) => ask({
      signal: AbortSignal.any([asked, signal]),
      descriptor: { id: 'plugin.guidance', metadata: { title: 'Use Agent Plugin guidance?', actionVerb: 'Use guidance',
        summary: 'Load guidance from these Agent Plugins for this reply. Decline to answer without it.' } },
      details: matches.map(({ name, why }) => ({ label: name, value: why })),
    }) } : {}),
    usage: (usage) => {
      // An empty set clears the previous Using strip, including after history reload.
      latest = { kind: 'ext', name: 'agent_plugins', data: usage };
      turn.project(latest);
    },
    notice: (text) => { if (text) turn.project({ kind: 'text', text: text + '\n\n' }); },
    usageEvents: () => latest ? [latest] : [],
  };
}
