import { createChatProgress } from './chat-progress.ts';
import { answerLiveDocument } from './live-document.ts';
import { liveDocumentEvent } from '../contracts/live-document.ts';
import { assistantContext as contextSchema } from '../contracts/assistant-context.ts';
import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';
import { redactError } from '../contracts/redaction.ts';
import type { ChatTransport, RunHandlers, StartRunInput } from '@jini-ai/chat';
import { createAgUiApprovalRelay } from '@jini-ai/chat/core/assistant-client/ag-ui-approval-relay';
import { createAgUiFetchAgent, createAgUiRunClient, type AgUiClient } from '@jini-ai/chat/transports/ag-ui';
import { agUiPath, approvalEventName, chatEventNames, isAgUiTerminal, openPageEventName, viewEvents, viewRevisionChanged } from '../contracts/chat-ag-ui.ts';
import { fileItemKey, FILES_PANEL_ID, viewerRoute } from '../features/files/contracts/index.ts';
import { z } from 'zod';
import { readWorkspaceContext, sectionsFor } from '../contracts/workspace-context.ts';
import { MAX_CHAT_PROMPT_LENGTH, type ChatBridge } from '../contracts/bridge.ts';

import type { Translate } from './i18n/index.ts';

const english: Translate = (key, vars) => key.replace(/\{(\w+)\}/gu, (match, name: string) => String(vars?.[name] ?? match));

type Copy = { t: Translate; locale: string };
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

function ipcAgent({ bridge, wire, t }: { bridge: ChatBridge['agUiIpc']; wire: RunAgentInput; t: Translate }): AgUiClient {
  const abortController = new AbortController();
  return {
    abortController, abortRun: () => abortController.abort(),
    run: () => ({ subscribe: ({ next, error, complete }) => {
      if (!bridge) { error(new Error(t('Chat is unavailable.'))); return; }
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

/** Opens a page the agent asked for (such as a design board) in this window only: the one running the chat. */
function isFileDestination(page: string) {
  const [route, query] = page.split('?', 2);
  if (route === 'office-docs' || route === 'office-sheets') return Boolean(viewerRoute('#/' + page));
  if ((route !== FILES_PANEL_ID && route !== 'files') || !query) return false;
  return [...new URLSearchParams(query)].every(([key, value]) =>
    key === 'folder' ? z.uuid().safeParse(value).success : key === 'item' ? fileItemKey.safeParse(value).success : (key === 'tab' && value === 'viewer') || (key === 'all' && value === '1'));
}

function openRequestedPage(page: unknown) {
  if (typeof page !== 'string' || page.length > 240 || (!/^[a-z][\w-]*(?:\/[\w-]+)*(?:\?(?:id|view)=[0-9a-f-]{36})?$/u.test(page) && !isFileDestination(page))) return;
  location.hash = '/' + page;
  return location.hash;
}

function segmentAgent({ bridge, wire, t }: { bridge: ChatBridge; wire: RunAgentInput; t: Translate }): AgUiClient {
  const request = bridge.agUiHttp;
  const agent = request ? createAgUiFetchAgent({ request: async ({ signal }) => {
    const response = await request({ input: wire, signal });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: string } | null;
      throw Object.assign(new Error(t(body?.error ?? 'The chat endpoint is unavailable.')), { status: response.status });
    }
    return response;
  } }) : ipcAgent({ bridge: bridge.agUiIpc, wire, t });

  // The host adds the latest user turn, attachment references and replay addresses to the request.
  return { ...agent, run: () => ({ subscribe: (observer) => agent.run(wire).subscribe({
    ...observer, next: (event) => observer.next(normalizeChatFrame(event as AGUIEvent, t)),
  }) }) };
}

function normalizeChatFrame(event: AGUIEvent, t: Translate): AGUIEvent {
  if (event.type === EventType.RUN_ERROR) return { ...event, message: t(event.message) };
  if (event.type === EventType.CUSTOM && event.name === viewEvents.place) {
    return { ...event, name: chatEventNames.extensionPrefix + 'a2ui' };
  }
  return event;
}

function emptyInput({ threadId, runId }: { threadId: string; runId: string }): RunAgentInput {
  return { threadId, runId, state: null, messages: [], tools: [], context: [], forwardedProps: {} };
}

function attachmentAwareUser(history: StartRunInput['history'], { t, locale }: Copy) {
  const user = history.findLast((message) => message.role === 'user');
  const attachmentRefs = user?.attachments?.map(({ path }) => path) ?? [];
  if (!user || (!user.content && !attachmentRefs.length)) throw new Error(t('Enter a message first.'));
  if (user.content.trim().length > MAX_CHAT_PROMPT_LENGTH) throw new Error(t('Messages are limited to {limit} characters.', { limit: MAX_CHAT_PROMPT_LENGTH.toLocaleString(locale) }));
  return { id: user.id, content: user.content || t('Review the attached files.'), attachmentRefs, secretRedaction: user.secretRedaction };
}

function startInput({ input, threadId, copy }: { input: StartRunInput; threadId: string; copy: Copy }): RunAgentInput {
  const { id, content, attachmentRefs, secretRedaction } = attachmentAwareUser(input.history, copy);
  if (!input.agentId) throw new Error(copy.t('Choose an installed agent.'));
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

function deliverLiveDocument({ event, ...ports }: Omit<Parameters<typeof answerLiveDocument>[0], 'token'> & { event: AGUIEvent }) {
  if (event.type === EventType.CUSTOM && event.name === liveDocumentEvent && typeof event.value === 'string') {
    void answerLiveDocument({ token: event.value, ...ports }).catch(() => {});
  }
}

function consumeLiveEvent(event: AGUIEvent, approval: ReturnType<typeof approvalState>, originalHash: string, openPage: (page: unknown) => void) {
  if (event.type !== EventType.CUSTOM) return false;
  if (event.name === liveDocumentEvent) return true;
  if (event.name === openPageEventName) { openPage(event.value); return true; }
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

function observeSegment({ bridge, relay, approval, wire, signal, handlers, t, observeReply }: {
  bridge: ChatBridge; relay: ReturnType<typeof createAgUiApprovalRelay>; approval: ReturnType<typeof approvalState>;
  wire: RunAgentInput; signal: AbortSignal; handlers: RunHandlers; t: Translate; observeReply?: (event: AGUIEvent) => void;
}) {
  const originalHash = location.hash;
  let editorHash = originalHash;
  let relayInput = wire;
  const client = createAgUiRunClient({ ports: {
    endpoint: agUiPath, runIdPrefix: '', mintId: () => wire.runId, customEventNames: chatEventNames,
    createAgent: () => segmentAgent({ bridge, wire, t }),
    observe: ({ event: raw }) => {
      if (signal.aborted) return;
      const event = raw as AGUIEvent;
      if (event.type === EventType.RUN_STARTED && !wire.resume?.length) {
        // A reload can reattach to a later delivery segment of the same logical run.
        relayInput = emptyInput({ threadId: wire.threadId, runId: event.runId });
      }
      deliverLiveDocument({ event, bridge, editorHash, signal });
      relay.observe({ threadId: wire.threadId, input: relayInput, event });
      observeReply?.(event);
      if (event.type === EventType.RUN_ERROR && event.code === 'abort') {
        handlers.onCheckpoint?.({ id: wire.runId, role: 'assistant', content: '', runStatus: 'canceled' });
      }
    },
    onLiveEvent: ({ event }) => consumeLiveEvent(event, approval, originalHash, (page) => {
      editorHash = openRequestedPage(page) ?? editorHash;
    }),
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

function createResumeRelay(segment: (params: SegmentInput) => Promise<{ runId: string }>, copy: () => Copy) {
  const relay: ReturnType<typeof createAgUiApprovalRelay> = createAgUiApprovalRelay({ ports: {
    isAccepted: () => false,
    copy: { get expired() { return copy().t('This approval expired.'); }, get unsent() { return copy().t('Could not send your approval.'); } },
    resume: ({ input, handlers, threadId, parentRunId, resume }) => {
      const wire = { ...emptyInput({ threadId, runId: crypto.randomUUID() }), parentRunId, resume };
      relay.bindResume({ input: wire });
      return segment({ wire, signal: input.signal, handlers });
    },
  } });
  return relay;
}

export function createChatTransport({ bridge, threadId, onReply, copy = () => ({ t: english, locale: 'en' }) }: {
  bridge: ChatBridge; threadId: string; onReply?: SpokenReply; copy?: () => Copy;
}) {
  const approval = approvalState();
  const progress = createChatProgress();
  let stopWork: Promise<void> | undefined;
  let spoken: ReturnType<typeof trackReply> | undefined;
  const relay = createResumeRelay((params) => segment(params), copy);
  const segment = (params: SegmentInput): Promise<{ runId: string }> =>
    observeSegment({ bridge, relay, approval, t: copy().t, ...params, observeReply: (event) => {
      progress.observe(event);
      if (shouldTrackReply(params.wire)) spoken?.(event);
      if (completedReply(event) || event.type === EventType.RUN_ERROR) spoken = undefined;
    } });
  const stopRun = (runId: string) => {
    spoken = undefined;
    progress.clear();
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
      const wire = startInput({ input, threadId: input.conversationId ?? threadId, copy: copy() });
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

  return Object.assign(transport, { progress, approval: bindApprovalControls({ approval, relay }) });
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
