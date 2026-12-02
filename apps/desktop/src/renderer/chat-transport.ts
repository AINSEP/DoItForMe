import { assistantContext as contextSchema } from '../contracts/assistant-context.ts';
import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';
import { redactError } from '../contracts/redaction.ts';
import type { ChatTransport, RunHandlers, StartRunInput } from '@jini-ai/chat';
import { createAgUiApprovalRelay } from '@jini-ai/chat/core/assistant-client/ag-ui-approval-relay';
import { createAgUiFetchAgent, createAgUiRunClient, type AgUiClient } from '@jini-ai/chat/transports/ag-ui';
import { agUiPath, approvalEventName, chatEventNames, isAgUiTerminal, viewEvents, viewRevisionChanged } from '../contracts/chat-ag-ui.ts';
import { readWorkspaceContext, sectionsFor } from '../contracts/workspace-context.ts';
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

function ipcAgent({ bridge, wire }: { bridge: ChatBridge['agUiIpc']; wire: RunAgentInput }): AgUiClient {
  const abortController = new AbortController();
  return {
    abortController, abortRun: () => abortController.abort(),
    run: () => ({ subscribe: ({ next, error, complete }) => {
      if (!bridge) { error(new Error('Chat is unavailable.')); return; }
      return readOverIpc({ bridge, wire, signal: abortController.signal, receive: next }).then(complete, error);
    } }),
  };
}

function switchWorkspaceSection({ section, originalHash }: { section: string; originalHash: string }) {
  if (location.hash !== originalHash) return;
  const current = readWorkspaceContext(originalHash);
  if (!current || current.recordId || !sectionsFor(current.page).includes(section) || current.section === section) return;
  const [path, query] = originalHash.split('?', 2);
  const params = new URLSearchParams(query);
  params.set('tab', section);
  location.hash = `${path}?${params}`;
}

function segmentAgent({ bridge, wire }: { bridge: ChatBridge; wire: RunAgentInput }): AgUiClient {
  const request = bridge.agUiHttp;
  const agent = request ? createAgUiFetchAgent({ request: async ({ signal }) => {
    const response = await request({ input: wire, signal });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: string } | null;
      throw Object.assign(new Error(body?.error ?? 'The chat endpoint is unavailable.'), { status: response.status });
    }
    return response;
  } }) : ipcAgent({ bridge: bridge.agUiIpc, wire });

  // The host adds the latest user turn, attachment references and replay addresses to the request.
  return { ...agent, run: () => ({ subscribe: (observer) => agent.run(wire).subscribe({
    ...observer, next: (event) => observer.next(normalizeViewPlacement(event as AGUIEvent)),
  }) }) };
}

function normalizeViewPlacement(event: AGUIEvent): AGUIEvent {
  if (event.type === EventType.CUSTOM && event.name === viewEvents.place) {
    return { ...event, name: chatEventNames.extensionPrefix + 'a2ui' };
  }
  return event;
}

function emptyInput({ threadId, runId }: { threadId: string; runId: string }): RunAgentInput {
  return { threadId, runId, state: null, messages: [], tools: [], context: [], forwardedProps: {} };
}

function attachmentAwareUser(history: StartRunInput['history']) {
  const user = history.findLast((message) => message.role === 'user');
  const attachmentRefs = user?.attachments?.map(({ path }) => path) ?? [];
  if (!user || (!user.content && !attachmentRefs.length)) throw new Error('Enter a message first.');
  if (user.content.trim().length > MAX_CHAT_PROMPT_LENGTH) throw new Error('Messages are limited to 32,000 characters.');
  return { id: user.id, content: user.content || 'Review the attached files.', attachmentRefs, secretRedaction: user.secretRedaction };
}

function startInput({ input, threadId }: { input: StartRunInput; threadId: string }): RunAgentInput {
  const { id, content, attachmentRefs, secretRedaction } = attachmentAwareUser(input.history);
  if (!input.agentId) throw new Error('Choose an installed agent.');
  const { model, reasoning, activeViewId, activeOfficeId, assistantContext, workspace } = input.context ?? {};
  return { ...emptyInput({ threadId, runId: crypto.randomUUID() }),
    messages: [{ id, role: 'user', content }],
    forwardedProps: { agentId: input.agentId, model, reasoning, activeViewId, activeOfficeId,
      assistantContext: contextSchema.safeParse(assistantContext).data, workspace, attachmentRefs, secretRedaction },
  };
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

function consumeLiveEvent(event: AGUIEvent, approval: ReturnType<typeof approvalState>, originalHash: string) {
  if (event.type !== EventType.CUSTOM) return false;
  if (event.name === approvalEventName) {
    approval.set(event.value as Approval);
    return true;
  }
  if (event.name === 'difm.workspace-section' && typeof event.value === 'string') {
    switchWorkspaceSection({ section: event.value, originalHash });
    return true;
  }
  if (event.name !== viewEvents.update) return false;
  window.dispatchEvent(new CustomEvent(viewRevisionChanged, { detail: event.value }));
  return true;
}

function observeSegment({ bridge, relay, approval, wire, signal, handlers, observeReply }: {
  bridge: ChatBridge; relay: ReturnType<typeof createAgUiApprovalRelay>; approval: ReturnType<typeof approvalState>;
  wire: RunAgentInput; signal: AbortSignal; handlers: RunHandlers; observeReply?: (event: AGUIEvent) => void;
}) {
  const originalHash = location.hash;
  let relayInput = wire;
  const client = createAgUiRunClient({ ports: {
    endpoint: agUiPath, runIdPrefix: '', mintId: () => wire.runId, customEventNames: chatEventNames,
    createAgent: () => segmentAgent({ bridge, wire }),
    observe: ({ event: raw }) => {
      if (signal.aborted) return;
      const event = raw as AGUIEvent;
      if (event.type === EventType.RUN_STARTED && !wire.resume?.length) {
        // A reload can reattach to a later delivery segment of the same logical run.
        relayInput = emptyInput({ threadId: wire.threadId, runId: event.runId });
      }
      relay.observe({ threadId: wire.threadId, input: relayInput, event });
      observeReply?.(event);
      if (event.type === EventType.RUN_ERROR && event.code === 'abort') {
        handlers.onCheckpoint?.({ id: wire.runId, role: 'assistant', content: '', runStatus: 'canceled' });
      }
    },
    onLiveEvent: ({ event }) => consumeLiveEvent(event, approval, originalHash),
  } });
  const input = { conversationId: wire.threadId, signal, history: [] };
  const attached: RunHandlers = { ...handlers, onDone: (events) => { if (!signal.aborted) handlers.onDone(events); } };
  if (wire.parentRunId && wire.resume?.length) {
    return client.resumeAgUiRun({ input, handlers: attached, threadId: wire.threadId,
      parentRunId: wire.parentRunId, resume: wire.resume });
  }
  return client.startAgUiRun({ input, handlers: attached });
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

type SpokenReply = (reply: { conversationId: string; text: string }) => void;

function trackReply(wire: RunAgentInput, notify: SpokenReply) {
  const chunks: string[] = [];
  return (event: AGUIEvent) => {
    if (event.type === EventType.TEXT_MESSAGE_CONTENT) chunks.push(event.delta);
    if (completedReply(event)) {
      notify({ conversationId: wire.threadId, text: chunks.join('') });
    }
  };
}

function shouldTrackReply(wire: RunAgentInput) {
  return !wire.parentRunId || Boolean(wire.resume?.length);
}

function completedReply(event: AGUIEvent) {
  return event.type === EventType.RUN_FINISHED && event.outcome?.type !== 'interrupt';
}

function createResumeRelay(segment: (params: SegmentInput) => Promise<{ runId: string }>) {
  const relay: ReturnType<typeof createAgUiApprovalRelay> = createAgUiApprovalRelay({ ports: {
    isAccepted: () => false,
    copy: { expired: 'This approval expired.', unsent: 'Could not send your approval.' },
    resume: ({ input, handlers, threadId, parentRunId, resume }) => {
      const wire = { ...emptyInput({ threadId, runId: crypto.randomUUID() }), parentRunId, resume };
      relay.bindResume({ input: wire });
      return segment({ wire, signal: input.signal, handlers });
    },
  } });
  return relay;
}

export function createChatTransport({ bridge, threadId, onReply }: { bridge: ChatBridge; threadId: string; onReply?: SpokenReply }) {
  const approval = approvalState();
  let stopWork: Promise<void> | undefined;
  let spoken: ReturnType<typeof trackReply> | undefined;
  const relay = createResumeRelay((params) => segment(params));
  const segment = (params: SegmentInput): Promise<{ runId: string }> =>
    observeSegment({ bridge, relay, approval, ...params, observeReply: (event) => {
      if (shouldTrackReply(params.wire)) spoken?.(event);
      if (completedReply(event) || event.type === EventType.RUN_ERROR) spoken = undefined;
    } });
  const stopRun = (runId: string) => {
    spoken = undefined;
    relay.release({ runId });
    approval.set(null);
    stopWork ??= bridge.stop({ runId }).catch((error: unknown) => {
      throw new Error(redactError(error));
    }).finally(() => { stopWork = undefined; });
    return stopWork;
  };

  const attach = attachReader({ relay, approval, segment });
  const transport: ChatTransport = {
    startRun: async (input, handlers) => {
      await stopWork;
      const wire = startInput({ input, threadId: input.conversationId ?? threadId });
      spoken = onReply ? trackReply(wire, onReply) : undefined;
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
