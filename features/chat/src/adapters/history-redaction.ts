import { setImmediate as yieldToHost } from 'node:timers/promises';
import { redactUserMessage, type ChatMessage } from '@jini-ai/chat';
import { commandDispatchId, redactChatCredentials } from '@difm/contracts';

const batch = 100;

/** Replay of saved text, a batch at a time: a long chat must not hold the main loop while it is checked. */
export async function redactHistory(history: readonly ChatMessage[]) {
  const safe: ChatMessage[] = [];
  for (const [index, message] of history.entries()) {
    if (index && index % batch === 0) await yieldToHost();
    const dispatchCalls = new Set(message.events?.flatMap((event) =>
      event.kind === 'tool_use' && event.name === commandDispatchId ? [event.id] : []));
    const events = dispatchCalls.size ? message.events?.filter((event) =>
      !(event.kind === 'tool_use' && dispatchCalls.has(event.id)) &&
      !(event.kind === 'tool_result' && dispatchCalls.has(event.toolUseId))) : message.events;
    safe.push(redactUserMessage({ message: events === message.events ? message : { ...message, events } },
      { redactUserText: redactChatCredentials }).message);
  }
  return safe;
}
