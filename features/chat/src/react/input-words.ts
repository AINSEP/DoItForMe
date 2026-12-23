import type { ChatMessage } from '@jini-ai/chat';

/**
 * Jini's accepted inputs carry one origin, which answers for the leading command. Whether the whole
 * message is the person's own words is kept here by accepted input id. An id with no entry is not.
 */
export function createInputWords() {
  const byId = new Map<string, boolean>();
  /** Sends the person started whose input id Jini has not shown yet. */
  let pending: { text: string; own: boolean }[] = [];
  const take = (text: string) => {
    const index = pending.findLastIndex((send) => send.text === text.trim());
    return index < 0 ? false : pending.splice(index, 1)[0]!.own;
  };
  return {
    expect: (text: string, own: boolean) => { pending = [...pending.slice(-4), { text: text.trim(), own }]; },
    noteQueued: (inputs: readonly { id: string; text: string }[]) => {
      for (const { id, text } of inputs) if (!byId.has(id)) byId.set(id, take(text));
    },
    read: (id: string) => byId.get(id) === true,
    /** `ids` are the accepted inputs a queued message was made of; a direct send has none. */
    claim: ({ id, content }: ChatMessage, ids: readonly string[]) => {
      if (ids.length) return ids.every((input) => byId.get(input) === true);
      if (!byId.has(id)) byId.set(id, take(content));
      return byId.get(id) === true;
    },
  };
}
