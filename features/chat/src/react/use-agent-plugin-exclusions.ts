import { reportRendererFailure } from './failures.js';
import { useEffect } from 'react';
import { AGENT_PLUGIN_STATE_CHANGED, readAgentPluginChatState, writeAgentPluginChatState } from '@jini-ai/chat/react';
import type { ChatMessage } from '@jini-ai/chat';
export type ExcludePlugins = (input: { conversationId: string; excluded: readonly string[] }) => Promise<void>;

type Usage = { conversationId: string; state: { excluded: readonly string[] } };

function latestUsage(messages: readonly ChatMessage[]): Usage | undefined {
  let latest: Usage | undefined;
  for (const message of messages) for (const event of message.events ?? []) {
    if (event.kind !== 'ext' || event.name !== 'agent_plugins') continue;
    const data = event.data as Partial<Usage> | null;
    if (typeof data?.conversationId === 'string' && Array.isArray(data.state?.excluded)) latest = data as Usage;
  }
  return latest;
}

/**
 * Jini's "Using:" strip keeps exclusions in localStorage; DIFM keeps each chat's plugin state in app.db.
 * The strip's × is sent to main, which owns the state, and exclusions the server already holds are copied
 * into localStorage so the strip hides them after a reload or in the other window.
 */
export function useAgentPluginExclusions({ exclude, messages }: { exclude?: ExcludePlugins; messages: readonly ChatMessage[] }) {
  useEffect(() => {
    if (!exclude) return;
    const sent = new Map<string, string>();
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ conversationId?: unknown; state?: { excluded?: unknown } }>).detail;
      const excluded = detail?.state?.excluded;
      if (typeof detail?.conversationId !== 'string' || !Array.isArray(excluded) || !excluded.length) return;
      const key = JSON.stringify(excluded);
      if (sent.get(detail.conversationId) === key) return;
      sent.set(detail.conversationId, key);
      void exclude({ conversationId: detail.conversationId, excluded: excluded.filter((id): id is string => typeof id === 'string') }).catch((error: unknown) => {
        reportRendererFailure(error, 'Save chat plugin exclusions');
        sent.delete(detail.conversationId as string);
      });
    };
    window.addEventListener(AGENT_PLUGIN_STATE_CHANGED, listener);
    return () => window.removeEventListener(AGENT_PLUGIN_STATE_CHANGED, listener);
  }, [exclude]);
  const usage = latestUsage(messages);
  useEffect(() => {
    if (!usage) return;
    const local = readAgentPluginChatState({ conversationId: usage.conversationId });
    if (usage.state.excluded.every((id) => local.excluded.includes(id))) return;
    writeAgentPluginChatState({ conversationId: usage.conversationId, state: { decision: local.decision, excluded: usage.state.excluded } });
  }, [usage]);
}
