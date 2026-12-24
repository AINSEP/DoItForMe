import { createBrowserChatQueueStorage, type ChatQueueStoragePort } from '@jini-ai/chat/react';
import { redactChatCredentials } from '@difm/contracts';
import { reportRendererFailure } from './failures.js';

const prefix = 'difm.chat.queue.v1:';
const stored = createBrowserChatQueueStorage({ prefix });

type Entry = { id?: unknown; names?: unknown };

function entries(value: string): Entry[] {
  const parsed: unknown = JSON.parse(value);
  return Array.isArray(parsed) ? parsed as Entry[] : [];
}

/** Message text is redacted before it is queued. File names are not, so they are redacted here. */
function scrubbed(value: string | null): string | null {
  if (value === null) return null;
  return JSON.stringify(entries(value).map((entry) => ({ ...entry,
    ...(Array.isArray(entry.names) && { names: entry.names.map((name) => redactChatCredentials({ text: String(name) }, {}).text) }) })));
}

/** Waiting messages survive a reload or a quit. Jini restores them for the person to send; it never sends them. */
export const queueStorage: ChatQueueStoragePort = {
  read: (input) => stored.read(input),
  write: ({ conversationId, value }) => stored.write({ conversationId, value: scrubbed(value) }),
  update: ({ conversationId, apply }) => stored.update!({ conversationId, apply: (current) => scrubbed(apply(current)) }),
};

/** Drops one message the app itself sent or discarded while no pane held it. */
export function forgetQueued({ conversationId, id }: { conversationId: string; id: string }) {
  const apply = (current: string | null) => {
    if (current === null) return null;
    const left = entries(current).filter((entry) => entry.id !== id);
    return left.length ? JSON.stringify(left) : null;
  };
  void Promise.resolve(queueStorage.update!({ conversationId, apply }))
    .catch((error: unknown) => reportRendererFailure(error, 'chat.queue.forget'));
}

/** A chat that is gone keeps no waiting messages. `conversations` must be the complete list. */
export function pruneQueues(conversations: readonly { id: string }[]) {
  const kept = new Set(conversations.map(({ id }) => id));
  try {
    for (const key of Object.keys(window.localStorage)) {
      const conversationId = key.slice(prefix.length);
      if (key.startsWith(prefix) && !kept.has(conversationId)) queueStorage.write({ conversationId, value: null });
    }
  } catch (error) {
    reportRendererFailure(error, 'chat.queue.prune');
  }
}
