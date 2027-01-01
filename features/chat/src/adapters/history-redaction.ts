import { setImmediate as yieldToHost } from 'node:timers/promises';
import { redactUserMessage, type ChatMessage } from '@jini-ai/chat';
import { commandDispatchId, redactChatCredentials } from '@difm/contracts';

const batch = 100;

export function visibleChatEvents<T extends NonNullable<ChatMessage['events']>[number]>(events: T[]) {
  const dispatchCalls = new Set(events.flatMap(event =>
    event.kind === 'tool_use' && event.name === commandDispatchId ? [event.id] : []));
  return dispatchCalls.size ? events.filter(event =>
    !(event.kind === 'tool_use' && dispatchCalls.has(event.id)) &&
    !(event.kind === 'tool_result' && dispatchCalls.has(event.toolUseId))) : events;
}

/** Replay of saved text, a batch at a time: a long chat must not hold the main loop while it is checked. */
export async function redactHistory(history: readonly ChatMessage[]) {
  const safe: ChatMessage[] = [];
  for (const [index, message] of history.entries()) {
    if (index && index % batch === 0) await yieldToHost();
    const events = message.events && visibleChatEvents(message.events);
    safe.push(redactUserMessage({ message: events === message.events ? message : { ...message, events } },
      { redactUserText: redactChatCredentials }).message);
  }
  return safe;
}
