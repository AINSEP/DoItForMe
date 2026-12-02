import type { ChatTransport, RunHandlers, StartRunInput } from '@jini-ai/chat';
import type { AgentEvent } from '@jini-ai/core/contracts/site/chat-core';
import { MAX_CHAT_PROMPT_LENGTH, type ChatBridge, type ChatEvent, type ChatStart } from '../contracts/bridge.ts';
import { readWorkspaceContext, sectionsFor, workspaceContext } from '../contracts/workspace-context.ts';

function switchWorkspaceSection({ section, originalHash }: { section: string; originalHash: string }) {
  if (location.hash !== originalHash) return;
  const current = readWorkspaceContext(originalHash);
  if (!current || current.recordId || !sectionsFor(current.page).includes(section) || current.section === section) return;
  const [path, query] = originalHash.split('?', 2);
  const params = new URLSearchParams(query);
  params.set('tab', section);
  location.hash = `${path}?${params}`;
}

type Reply = (text: string) => void;

function subscribe({ bridge, requestId, handlers, signal, reply }: {
  bridge: ChatBridge; requestId: string; handlers: RunHandlers; signal: AbortSignal; reply?: Reply;
}): () => void {
  const events: AgentEvent[] = [];
  const originalHash = location.hash;
  let failure: string | undefined;
  const close = () => { unsubscribe(); signal.removeEventListener('abort', close); };
  const finish = (status: Extract<ChatEvent, { kind: 'end' }>['status']) => {
    close();
    if (status === 'failed') handlers.onError(new Error(failure ?? 'The assistant reply failed.'));
    if (status === 'canceled') handlers.onCheckpoint?.({ id: requestId, role: 'assistant', content: '', runStatus: 'canceled', events });
    handlers.onDone(events);
    if (status === 'succeeded' && reply) reply(events.flatMap((event) => event.kind === 'text' ? [event.text] : []).join(''));
  };
  const receive = (message: ChatEvent) => {
    if (message.requestId !== requestId) return;
    if (message.kind === 'workspace-section') {
      switchWorkspaceSection({ section: message.section, originalHash });
      return;
    }
    if (message.kind === 'text' || message.kind === 'ext') {
      const { requestId: _, ...event } = message;
      events.push(event);
      handlers.onEvent(event);
      return;
    }
    if (message.kind === 'error') {
      failure ??= message.message;
      return;
    }
    finish(message.status);
  };
  const unsubscribe = bridge.onEvent({ listener: receive });
  signal.addEventListener('abort', close, { once: true });
  return close;
}

function attachmentAwareUser({ history }: Pick<StartRunInput, 'history'>) {
  const user = history.findLast((message) => message.role === 'user');
  if (!user) throw new Error('Enter a message first.');
  const attachmentRefs = user.attachments?.map(({ path }) => path) ?? [];
  if (!user.content && !attachmentRefs.length) throw new Error('Enter a message first.');
  if (user.content.trim().length > MAX_CHAT_PROMPT_LENGTH) throw new Error('Messages are limited to 32,000 characters.');
  return { id: user.id, prompt: user.content || 'Review the attached files.', attachmentRefs };
}

function selectedModel({ context }: Pick<StartRunInput, 'context'>) {
  const { model, reasoning, activeViewId, workspace } = context ?? {};
  return {
    ...(typeof model === 'string' ? { model } : {}),
    ...(typeof reasoning === 'string' ? { reasoning } : {}),
    ...(typeof activeViewId === 'string' ? { activeViewId } : {}),
    workspace: workspaceContext.safeParse(workspace).data,
  };
}

function readChatStart({ bridge, input, requestId }: { bridge: ChatBridge; input: StartRunInput; requestId: string }): ChatStart {
  const { id: messageId, prompt, attachmentRefs } = attachmentAwareUser({ history: input.history });
  const { agentId, conversationId } = input;
  if (!agentId) throw new Error('Choose an installed agent.');
  return {
    requestId, prompt, agentId, attachmentRefs,
    ...(conversationId && bridge.history ? { conversationId, messageId } : {}),
    ...selectedModel({ context: input.context }),
  };
}

async function startRun({ bridge, input, handlers, reply }: { bridge: ChatBridge; input: StartRunInput; handlers: RunHandlers; reply?: Reply }) {
  input.signal.throwIfAborted();
  const requestId = globalThis.crypto.randomUUID();
  const turn = readChatStart({ bridge, input, requestId });
  const close = subscribe({ bridge, requestId, handlers, signal: input.signal, reply });
  try {
    return await bridge.start(turn);
  } catch (error) {
    close();
    throw error;
  }
}

// The published bridged hook requires attachment and directory ports. Bind ChatTransport
// directly to keep those ports outside the desktop preload.
export function createChatTransport({ bridge, onReply }: {
  bridge: ChatBridge; onReply?: (input: { conversationId?: string; text: string }) => void;
}): ChatTransport {
  let pendingStop: Promise<void> | undefined;
  const holdStop = ({ stop }: { stop: () => Promise<void> }) => {
    if (pendingStop) return pendingStop;
    const work = stop();
    pendingStop = work;
    const release = () => { if (pendingStop === work) pendingStop = undefined; };
    void work.then(release, release);
    return work;
  };
  const stopRun = (runId: string) => holdStop({ stop: () => bridge.stop({ runId }) });
  return {
    startRun: async (input, handlers) => {
      await pendingStop;
      const request = startRun({ bridge, input, handlers, reply: onReply && ((text) => onReply({ text, conversationId: input.conversationId ?? undefined })) });
      const stopOnAccept = () => {
        void holdStop({ stop: () => request.then(({ runId }) => bridge.stop({ runId }), () => {}) })
          .catch((error: unknown) => console.error('Could not stop the assistant reply.', error));
      };
      input.cancelSignal?.addEventListener('abort', stopOnAccept, { once: true });
      try { return await request; }
      finally { input.cancelSignal?.removeEventListener('abort', stopOnAccept); }
    },
    stopRun,
    reattachRun: async () => { throw new Error('Reconnecting to a previous reply is not available.'); },
    fetchRunStatus: async () => null,
  };
}
