import { setImmediate as yieldToHost } from 'node:timers/promises';
import { redactUserMessage, type ChatMessage } from '@jini-ai/chat';
import { redactChatCredentials } from '@difm/contracts';

const batch = 100;

/** Replay of saved text, a batch at a time: a long chat must not hold the main loop while it is checked. */
export async function redactHistory(history: readonly ChatMessage[]) {
  const safe: ChatMessage[] = [];
  for (const [index, message] of history.entries()) {
    if (index && index % batch === 0) await yieldToHost();
    safe.push(redactUserMessage({ message }, { redactUserText: redactChatCredentials }).message);
  }
  return safe;
}
