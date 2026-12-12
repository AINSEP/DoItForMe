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

// The strip normally merges chip removals. A server snapshot is a replacement,
// including [] after a reset. Do not send its synchronous notification back as a user edit.
type SaveSnapshot = (key: string, value: string) => void;
let restoring = false;
export function restorePluginExclusions({ conversationId, state }: Usage, saveSnapshot: SaveSnapshot) {
  const local = readAgentPluginChatState({ conversationId });
  if (local.excluded.length === state.excluded.length && state.excluded.every((id) => local.excluded.includes(id))) return;
  restoring = true;
  try {
    writeAgentPluginChatState({ conversationId, state: { decision: local.decision, excluded: state.excluded } }, {
      storage: { getItem: () => null, setItem: saveSnapshot },
    });
  } finally { restoring = false; }
}

/**
 * Jini's "Using:" strip keeps exclusions in localStorage; DIFM keeps each chat's plugin state in app.db.
 * The strip's × is sent to main, which owns the state, and exclusions the server already holds are copied
 * into localStorage so the strip hides them after a reload or in the other window.
 */
export function useAgentPluginExclusions({ exclude, messages, saveSnapshot }: { saveSnapshot: SaveSnapshot; exclude?: ExcludePlugins; messages: readonly ChatMessage[] }) {
  useEffect(() => {
    if (!exclude) return;
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ conversationId?: unknown; state?: { excluded?: unknown } }>).detail;
      const excluded = detail?.state?.excluded;
      if (restoring || typeof detail?.conversationId !== 'string' || !Array.isArray(excluded) || !excluded.every((id) => typeof id === 'string')) return;
      void exclude({ conversationId: detail.conversationId, excluded }).catch((error: unknown) => {
        reportRendererFailure(error, 'Save chat plugin exclusions');
      });
    };
    window.addEventListener(AGENT_PLUGIN_STATE_CHANGED, listener);
    return () => window.removeEventListener(AGENT_PLUGIN_STATE_CHANGED, listener);
  }, [exclude]);
  const usage = latestUsage(messages);
  useEffect(() => {
    if (usage) restorePluginExclusions(usage, saveSnapshot);
  }, [usage, saveSnapshot]);
}
