import type { ChatTransport, RunHandlers, StartRunInput } from '@jini-ai/chat';
import type { AgentEvent } from '@jini-ai/core/contracts/site/chat-core';
import type { ChatBridge, ChatEvent } from '../contracts/bridge.ts';

function subscribe({ bridge, requestId, handlers, signal }: {
  bridge: ChatBridge; requestId: string; handlers: RunHandlers; signal: AbortSignal;
}): () => void {
  const events: AgentEvent[] = [];
  let reportedError = false;
  const close = () => { unsubscribe(); signal.removeEventListener('abort', close); };
  const receive = (message: ChatEvent) => {
    if (message.requestId !== requestId) return;
    if (message.kind === 'text') {
      const event = { kind: 'text', text: message.text } as const;
      events.push(event);
      handlers.onEvent(event);
      return;
    }
    if (message.kind === 'error') {
      reportedError = true;
      handlers.onError(new Error(message.message));
      return;
    }
    close();
    if (message.status === 'failed' && !reportedError) handlers.onError(new Error('The assistant reply failed.'));
    handlers.onDone(events);
  };
  const unsubscribe = bridge.onEvent({ listener: receive });
  signal.addEventListener('abort', close, { once: true });
  return close;
}

async function startRun({ bridge, input, handlers }: { bridge: ChatBridge; input: StartRunInput; handlers: RunHandlers }) {
  const user = input.history.findLast((message) => message.role === 'user');
  const { agentId, context } = input;
  if (!agentId) throw new Error('Choose an installed agent.');
  if (!user?.content) throw new Error('Enter a message first.');
  input.signal.throwIfAborted();
  const requestId = globalThis.crypto.randomUUID();
  const close = subscribe({ bridge, requestId, handlers, signal: input.signal });
  try {
    const { model, reasoning } = context ?? {};
    return await bridge.start({
      requestId, prompt: user.content, agentId,
      ...(input.conversationId && bridge.history ? { conversationId: input.conversationId, messageId: user.id } : {}),
      ...(typeof model === 'string' ? { model } : {}),
      ...(typeof reasoning === 'string' ? { reasoning } : {}),
    });
  } catch (error) {
    close();
    throw error;
  }
}

// The published bridged hook requires attachment and directory ports. The text-only
// surface binds the same ChatTransport directly so those ports never enter the preload.
export function createChatTransport({ bridge }: { bridge: ChatBridge }): ChatTransport {
  return {
    startRun: (input, handlers) => startRun({ bridge, input, handlers }),
    stopRun: (runId) => bridge.stop({ runId }),
    reattachRun: async () => { throw new Error('Reconnecting to a previous reply is not available.'); },
    fetchRunStatus: async () => null,
  };
}
