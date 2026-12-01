import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';
import type { AgUiEvent } from '@jini-ai/chat/core/ag-ui';
import type { ChatTransport, RunHandlers, StartRunInput } from '@jini-ai/chat';
import { createAgUiToAgentTranslationState, translateAgUiEventToAgentEvent } from '@jini-ai/chat/core/ag-ui/reduction';
import { createAgUiApprovalRelay } from '@jini-ai/chat/core/assistant-client/ag-ui-approval-relay';
import { createAgUiFetchAgent } from '@jini-ai/chat/transports/ag-ui';
import type { AgentEvent } from '@jini-ai/core/contracts/site/chat-core';
import { approvalEventName, chatEventNames, isAgUiTerminal, viewEvents, viewRevisionChanged } from '../contracts/chat-ag-ui.ts';
import { MAX_CHAT_PROMPT_LENGTH, type ChatBridge } from '../contracts/bridge.ts';

type Approval = { exchangeId: string; title: string; message: string; detail: string; expiresAtMs: number };
type Reader = (input: { wire: RunAgentInput; signal: AbortSignal; receive: (event: AGUIEvent) => void }) => Promise<void>;

function readOverIpc({ bridge, wire, signal, receive }: Parameters<Reader>[0] & { bridge: NonNullable<ChatBridge['agUiIpc']> }) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const deliveryId = crypto.randomUUID();
    const close = () => {
      unsubscribe();
      signal.removeEventListener('abort', abort);
      resolve();
    };
    const abort = () => { close(); void bridge.detach({ deliveryId }).catch(() => {}); };
    const unsubscribe = bridge.onEvent({ listener: (frame) => {
      if (frame.deliveryId !== deliveryId || signal.aborted) return;
      receive(frame.event);
      if (isAgUiTerminal(frame.event)) close();
    } });
    signal.addEventListener('abort', abort, { once: true });
    void bridge.start({ input: wire, deliveryId }).catch((error: unknown) => { reject(error); close(); });
  });
}

function streamReader({ bridge }: { bridge: ChatBridge }): Reader {
  if (bridge.agUiHttp) {
    const request = bridge.agUiHttp;
    return ({ wire, signal, receive }) => new Promise((resolve, reject) => {
      const agent = createAgUiFetchAgent({ request: async ({ input }) => {
        const response = await request({ input, signal });
        if (!response.ok) {
          const body = await response.json().catch(() => null) as { error?: string } | null;
          throw Object.assign(new Error(body?.error ?? 'The chat endpoint is unavailable.'), { status: response.status });
        }
        return response;
      } });
      void agent.run(wire).subscribe({ next: receive, error: reject, complete: resolve });
    });
  }
  const ipc = bridge.agUiIpc;
  return (input) => ipc ? readOverIpc({ ...input, bridge: ipc }) : Promise.reject(new Error('Chat is unavailable.'));
}

function emptyInput({ threadId, runId }: { threadId: string; runId: string }): RunAgentInput {
  return { threadId, runId, state: null, messages: [], tools: [], context: [], forwardedProps: {} };
}

function attachmentAwareUser(history: StartRunInput['history']) {
  const user = history.findLast((message) => message.role === 'user');
  const attachmentRefs = user?.attachments?.map(({ path }) => path) ?? [];
  if (!user || (!user.content && !attachmentRefs.length)) throw new Error('Enter a message first.');
  if (user.content.trim().length > MAX_CHAT_PROMPT_LENGTH) throw new Error('Messages are limited to 32,000 characters.');
  return { id: user.id, content: user.content || 'Review the attached files.', attachmentRefs };
}

function startInput({ input, threadId }: { input: StartRunInput; threadId: string }): RunAgentInput {
  const { id, content, attachmentRefs } = attachmentAwareUser(input.history);
  if (!input.agentId) throw new Error('Choose an installed agent.');
  const { model, reasoning, activeViewId } = input.context ?? {};
  return { ...emptyInput({ threadId, runId: crypto.randomUUID() }),
    messages: [{ id, role: 'user', content }],
    forwardedProps: { agentId: input.agentId, model, reasoning, activeViewId, attachmentRefs },
  };
}

function emitChatEvent({ event, state, handlers, collected }: {
  event: AGUIEvent; state: ReturnType<typeof createAgUiToAgentTranslationState>; handlers: RunHandlers; collected: AgentEvent[];
}) {
  if (event.type === EventType.CUSTOM && event.name === viewEvents.update) {
    window.dispatchEvent(new CustomEvent(viewRevisionChanged, { detail: event.value }));
    return;
  }
  const frame = event.type === EventType.CUSTOM && event.name === viewEvents.place
    ? { ...event, name: chatEventNames.extensionPrefix + 'a2ui' } : event;
  for (const entry of translateAgUiEventToAgentEvent({ event: frame as AgUiEvent, state }, {})) {
    collected.push(entry);
    handlers.onEvent(entry);
  }
}

function approvalState() {
  let pending: Approval | null = null;
  const listeners = new Set<() => void>();
  const set = (value: Approval | null) => {
    if (value === pending) return;
    pending = value;
    for (const listener of listeners) listener();
  };
  return { set, get: () => pending, subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  } };
}

function finishSegment({ event, runId, handlers, collected }: {
  event: Extract<AGUIEvent, { type: EventType.RUN_FINISHED | EventType.RUN_ERROR }>;
  runId: string; handlers: RunHandlers; collected: AgentEvent[];
}) {
  if (event.type === EventType.RUN_ERROR) {
    if (event.code === 'abort') handlers.onCheckpoint?.({ id: runId, role: 'assistant', content: '', runStatus: 'canceled' });
    else handlers.onError(new Error(event.message));
  }
  handlers.onDone(collected);
}

function observeSegment({ read, relay, approval, wire, signal, handlers }: {
  read: Reader; relay: ReturnType<typeof createAgUiApprovalRelay>; approval: ReturnType<typeof approvalState>;
  wire: RunAgentInput; signal: AbortSignal; handlers: RunHandlers;
}) {
  const state = createAgUiToAgentTranslationState({ customEventNames: chatEventNames }, {});
  const collected: AgentEvent[] = [];
  let started!: (value: { runId: string }) => void;
  let failed!: (error: Error) => void;
  const accepted = new Promise<{ runId: string }>((resolve, reject) => { started = resolve; failed = reject; });
  let began = false;
  let terminal = false;
  let relayInput = wire;
  function receive(event: AGUIEvent) {
    if (signal.aborted || terminal) return;
    if (event.type === EventType.RUN_STARTED) {
      began = true;
      if (!wire.resume?.length) relayInput = emptyInput({ threadId: wire.threadId, runId: event.runId });
      started({ runId: event.runId });
    }
    relay.observe({ threadId: wire.threadId, input: relayInput, event });
    if (event.type === EventType.CUSTOM && event.name === approvalEventName) {
      approval.set(event.value as Approval);
    } else if (isAgUiTerminal(event)) {
      terminal = true;
      finishSegment({ event, runId: wire.runId, handlers, collected });
    } else emitChatEvent({ event, state, handlers, collected });
  }
  void read({ wire, signal, receive }).then(() => {
    if (!terminal) throw new Error('The chat event stream closed early.');
  }).catch((error: unknown) => {
    const failure = error instanceof Error ? error : new Error(String(error));
    if (!began) failed(failure);
    else if (!signal.aborted && !terminal) { handlers.onError(failure); handlers.onDone(collected); }
  });
  return accepted;
}

type SegmentInput = Pick<Parameters<typeof observeSegment>[0], 'wire' | 'signal' | 'handlers'>;

function attachReader({ relay, approval, segment }: {
  relay: ReturnType<typeof createAgUiApprovalRelay>; approval: ReturnType<typeof approvalState>;
  segment: (input: SegmentInput) => Promise<{ runId: string }>;
}) {
  return async ({ wire, runId, signal, handlers }: SegmentInput & { runId: string }) => {
    signal.throwIfAborted();
    const relayed = relay.beginTurn({ threadId: wire.threadId, signal, handlers: {
      ...handlers, onDone: (events) => { approval.set(null); handlers.onDone(events); },
    } });
    relay.bindRun({ threadId: wire.threadId, runId });
    try { await segment({ wire, signal, handlers: relayed }); }
    catch (error) {
      // A remount already detached this reader and may have registered a new reader for the same run.
      if (!signal.aborted) relay.discard({ runId });
      throw error;
    }
  };
}

export function createChatTransport({ bridge, threadId }: { bridge: ChatBridge; threadId: string }) {
  const read = streamReader({ bridge });
  const approval = approvalState();
  let stopWork: Promise<void> | undefined;
  const segment = (params: SegmentInput): Promise<{ runId: string }> =>
    observeSegment({ read, relay, approval, ...params });
  const relay: ReturnType<typeof createAgUiApprovalRelay> = createAgUiApprovalRelay({ ports: {
    isAccepted: () => false,
    copy: { expired: 'This approval expired.', unsent: 'Could not send your approval.' },
    resume: ({ input, handlers, threadId, parentRunId, resume }) => {
      const wire = { ...emptyInput({ threadId, runId: crypto.randomUUID() }), parentRunId, resume };
      relay.bindResume({ input: wire });
      return segment({ wire, signal: input.signal, handlers });
    },
  } });
  const stopRun = (runId: string) => {
    relay.release({ runId });
    approval.set(null);
    stopWork ??= bridge.stop({ runId }).finally(() => { stopWork = undefined; });
    return stopWork;
  };

  const attach = attachReader({ relay, approval, segment });
  const transport: ChatTransport = {
    startRun: async (input, handlers) => {
      await stopWork;
      const wire = startInput({ input, threadId: input.conversationId ?? threadId });
      const stop = () => { void stopRun(wire.runId).catch(() => {}); };
      const cancel = input.cancelSignal;
      cancel?.addEventListener('abort', stop, { once: true });
      try {
        await attach({ wire, runId: wire.runId, signal: input.signal, handlers });
        return { runId: wire.runId };
      } finally { cancel?.removeEventListener('abort', stop); }
    },
    stopRun,
    reattachRun: (runId, handlers, options) => attach({
      wire: { ...emptyInput({ threadId, runId: crypto.randomUUID() }), parentRunId: runId },
      runId, signal: options?.signal ?? new AbortController().signal, handlers,
    }),
    fetchRunStatus: async () => null,
  };

  return Object.assign(transport, { approval: bindApprovalControls({ approval, relay }) });
}

function bindApprovalControls({ approval, relay }: {
  approval: ReturnType<typeof approvalState>; relay: ReturnType<typeof createAgUiApprovalRelay>;
}) {
  return { ...approval, answer: async (value: Approval, allow: boolean) => {
    const sent = await relay.answer({ exchangeId: value.exchangeId, allow });
    if (approval.get() === value) approval.set(null);
    return sent;
  } };
}
