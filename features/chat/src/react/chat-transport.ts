import { openRoute, readRoute, subscribeRoute } from '@difm/contracts/route-location';
import { interpolate } from '@jini-ai/core/text';
import { pageReloadEvent, renderRecoveryEvent } from '@difm/contracts';
import { isAgentPageDestination } from '@difm/contracts';
import { createChatProgress } from './chat-progress.js';
import { createEngineFailure } from './engine-failure.js';
import { mayMovePage } from './chat-on-screen.js';

import { liveDocumentEvent } from '@difm/contracts';
import { assistantContext as contextSchema } from '@difm/contracts';
import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';
import { redactError } from '@difm/contracts';
import type { ChatTransport, RunHandlers, StartRunInput } from '@jini-ai/chat';
import { createAgUiFetchAgent, createAgUiRunClient, type AgUiClient } from '@jini-ai/chat/transports/ag-ui';
import { agUiPath, chatEventNames, isAgUiTerminal, openPageEventName, viewEvents } from '@difm/contracts';
import { readWorkspaceContext, sectionsFor } from '@difm/contracts';
import { MAX_CHAT_PROMPT_LENGTH, type ChatRendererDelivery } from '@difm/contracts';

import type { I18nContextValue } from '@jini-ai/ui';
type Translate = I18nContextValue['t'];

const english: Translate = (key, vars) => interpolate({ template: key, vars });

type Copy = { t: Translate; locale: string };
type Reader = (input: { wire: RunAgentInput; signal: AbortSignal; receive: (event: AGUIEvent) => void }) => Promise<void>;

function readOverIpc({ bridge, wire, signal, receive, failed }: Parameters<Reader>[0] & { bridge: NonNullable<ChatRendererDelivery['ipc']>; failed?: DeliveryError }) {
  const { open, close: detach, listen } = bridge;
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const deliveryId = crypto.randomUUID();
    const close = () => {
      unsubscribe();
      signal.removeEventListener('abort', abort);
      resolve();
    };
    const abort = () => { close(); void detach({ deliveryId }).catch((error: unknown) => { failed?.(error); }); };
    const unsubscribe = listen({ listener: (frame) => {
      if (frame.deliveryId !== deliveryId || signal.aborted) return;
      receive(frame.event);
      if (isAgUiTerminal(frame.event)) close();
    } });
    signal.addEventListener('abort', abort, { once: true });
    void open({ input: wire, deliveryId }).catch((error: unknown) => { reject(error); close(); });
  });
}

function ipcAgent({ bridge, wire, t, failed }: { bridge: ChatRendererDelivery['ipc']; wire: RunAgentInput; t: Translate; failed?: DeliveryError }): AgUiClient {
  const abortController = new AbortController();
  return {
    abortController, abortRun: () => abortController.abort(),
    run: () => ({ subscribe: ({ next, error, complete }) => {
      if (!bridge) { error(new Error(t('Chat is unavailable.'))); return; }
      return readOverIpc({ bridge, wire, signal: abortController.signal, receive: next, failed }).then(complete, error);
    } }),
  };
}

function switchWorkspaceSection({ section, originalHash }: { section: string; originalHash: string }) {
  if (readRoute() !== originalHash) return;
  const current = readWorkspaceContext(originalHash);
  if (!current || current.recordId || !sectionsFor(current.page).includes(section) || current.section === section) return;
  const [path, query] = originalHash.split('?', 2);
  const params = new URLSearchParams(query);
  params.set('tab', section);
  openRoute(`${path}?${params}`);
}

/** Open a requested page only in the window running this chat. */
function openRequestedPage(page: unknown) {
  if (typeof page !== 'string' || page.length > 1800 || !isAgentPageDestination(page)) return;
  const fromMainChat = /^#?\/chat(?:[?]|$)/u.test(readRoute());
  // Main Chat closes the dock while active. Wait until the destination mounts
  // before revealing the same conversation alongside the requested page.
  if (fromMainChat && /^(?:calendar|tasks[?](?:[^#]*&)?view=needs-you|action-items)(?:[?&]|$)/u.test(page)) {
    const stop = subscribeRoute(() => { stop(); window.setTimeout(() => window.dispatchEvent(new window.Event(openPageEventName))); });
  }
  openRoute('/' + page);
  return readRoute();
}

function segmentAgent({ bridge, wire, t, failed }: { bridge: ChatRendererDelivery; wire: RunAgentInput; t: Translate; failed?: DeliveryError }): AgUiClient {
  const { readHttp: request } = bridge;
  const agent = request ? createAgUiFetchAgent({ request: async ({ signal }) => {
    const response = await request({ input: wire, signal });
    if (!response.ok) {
      const body = await response.json().catch((error: unknown) => { failed?.(error); return null; }) as { error?: string } | null;
      throw Object.assign(new Error(t(body?.error ?? 'The chat endpoint is unavailable.')), { status: response.status });
    }
    return response;
  } }) : ipcAgent({ bridge: bridge.ipc, wire, t, failed });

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

/** Whether the whole message is the person's own words. Without a record the answer is no. */
type OwnWords = (message: StartRunInput['history'][number]) => boolean;

/** `origin` answers for a leading command; learning also needs every word to be the person's own. */
function personMarks({ input, ownWords }: { input: StartRunInput; ownWords: OwnWords }) {
  if (input.context?.origin !== 'composer') return {};
  const user = input.history.findLast((message) => message.role === 'user');
  return { ownCommand: true, ...(user && ownWords(user) && { typed: true }) };
}

function startInput({ input, threadId, copy, ownWords }: { input: StartRunInput; threadId: string; copy: Copy; ownWords: OwnWords }): RunAgentInput {
  const { id, content, attachmentRefs, secretRedaction } = attachmentAwareUser(input.history, copy);
  if (!input.agentId) throw new Error(copy.t('Choose an installed agent.'));
  const { model, reasoning, activeViewId, activeOfficeId, assistantContext, workspace, pageContext } = input.context ?? {};
  return { ...emptyInput({ threadId, runId: crypto.randomUUID() }),
    messages: [{ id, role: 'user', content }],
    forwardedProps: { agentId: input.agentId, model, reasoning, activeViewId, activeOfficeId,
      assistantContext: contextSchema.safeParse(assistantContext).data, workspace, pageContext, attachmentRefs, ...(input.folders?.length && { folders: input.folders }), secretRedaction, ...personMarks({ input, ownWords }) },
  };
}

type LiveDocumentSlot = (input: { token: string; runId: string; editorHash: string; signal: AbortSignal; onScreen: () => boolean }) => Promise<void>;
type DeliveryError = (error: unknown) => void;

function deliverLiveDocument({ event, answer, runId, editorHash, signal, failed, onScreen }: {
  event: AGUIEvent; answer?: LiveDocumentSlot; runId: string; editorHash: string; signal: AbortSignal; failed?: DeliveryError; onScreen: () => boolean;
}) {
  if (event.type === EventType.CUSTOM && event.name === liveDocumentEvent && typeof event.value === 'string') {
    void answer?.({ token: event.value, runId, editorHash, signal, onScreen }).catch((error: unknown) => { failed?.(error); });
  }
}

const pageMoves: readonly string[] = [pageReloadEvent, openPageEventName, 'difm.workspace-section'];
const refusedMove = (name: string, onScreen: () => boolean) => pageMoves.includes(name) && !onScreen();

function consumeLiveEvent(event: AGUIEvent, originalHash: string, onScreen: () => boolean, openPage: (page: unknown) => void, viewChanged: (revision: unknown) => void) {
  if (event.type !== EventType.CUSTOM) return false;
  if (event.name === liveDocumentEvent) return true;
  // A chat that is not on screen never moves the page. Its tools hear why from the page exchange.
  if (refusedMove(event.name, onScreen)) return true;
  if (event.name === pageReloadEvent) {
    // Do not remount a different page if the operator navigated during the chat turn.
    if (readRoute() === originalHash) window.dispatchEvent(new Event(renderRecoveryEvent));
    return true;
  }
  if (event.name === openPageEventName) { openPage(event.value); return true; }
  if (event.name === 'difm.workspace-section' && typeof event.value === 'string') {
    switchWorkspaceSection({ section: event.value, originalHash });
    return true;
  }
  if (event.name !== viewEvents.update) return false;
  viewChanged(event.value);
  return true;
}

function observeSegment({ bridge, wire, signal, handlers, t, observeReply, answer, failed }: {
  bridge: ChatRendererDelivery; answer?: LiveDocumentSlot; failed?: DeliveryError;
  wire: RunAgentInput; signal: AbortSignal; handlers: RunHandlers; t: Translate; observeReply?: (event: AGUIEvent) => void;
}) {
  const { viewChanged } = bridge;
  const originalHash = readRoute();
  let editorHash = originalHash;
  const onScreen = () => mayMovePage(wire.threadId);
  const client = createAgUiRunClient({ ports: {
    endpoint: agUiPath, runIdPrefix: '', mintId: () => wire.runId, customEventNames: chatEventNames,
    createAgent: () => segmentAgent({ bridge, wire, t, failed }),
    observe: ({ event: raw }) => {
      if (signal.aborted) return;
      const event = raw as AGUIEvent;
      // A follow-on segment reads the run its parent started.
      deliverLiveDocument({ event, answer, runId: wire.parentRunId ?? wire.runId, editorHash, signal, failed, onScreen });
      observeReply?.(event);
      if (event.type === EventType.RUN_ERROR && event.code === 'abort') {
        handlers.onCheckpoint?.({ id: wire.runId, role: 'assistant', content: '', runStatus: 'canceled' });
      }
    },
    onLiveEvent: ({ event }) => consumeLiveEvent(event, originalHash, onScreen, (page) => {
      editorHash = openRequestedPage(page) ?? editorHash;
    }, viewChanged),
  } });
  const input = { conversationId: wire.threadId, signal, history: [] };
  const attached: RunHandlers = { ...handlers, onDone: (events) => { if (!signal.aborted) handlers.onDone(events); } };
  return client.startAgUiRun({ input, handlers: attached });
}

type SegmentInput = Pick<Parameters<typeof observeSegment>[0], 'wire' | 'signal' | 'handlers'> & { frame?: (event: AGUIEvent) => void };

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
  return !wire.parentRunId;
}

function completedReply(event: AGUIEvent) {
  return event.type === EventType.RUN_FINISHED && event.outcome?.type !== 'interrupt';
}

type Segment = (params: SegmentInput) => Promise<{ runId: string }>;

function replayAcceptedTurn({ segment, wire, signal, handlers, skip, frame }: SegmentInput & { segment: Segment; skip: number }) {
  let seen = 0;
  return segment({
    wire: { ...emptyInput({ threadId: wire.threadId, runId: crypto.randomUUID() }), parentRunId: wire.runId },
    signal, frame,
    handlers: {
      ...handlers,
      onEvent: (event) => { if (++seen > skip) handlers.onEvent(event); },
    },
  });
}

async function startRecoverableTurn({ segment, wire, input, handlers, stop, replay }: {
  segment: Segment; wire: RunAgentInput; input: StartRunInput; handlers: RunHandlers; stop: () => void;
  replay: () => ((event: AGUIEvent) => void) | undefined;
}) {
  const { signal, cancelSignal } = input;
  let started = false;
  let terminal = false;
  let recovering = false;
  let delivered = 0;
  const release = () => {
    cancelSignal?.removeEventListener('abort', stop);
    signal.removeEventListener('abort', release);
  };
  const finish: RunHandlers['onDone'] = (events) => { release(); handlers.onDone(events); };
  const onError: RunHandlers['onError'] = (error) => {
    if (!started || terminal || cancelSignal?.aborted || signal.aborted) { handlers.onError(error); return; }
    recovering = true;
    // The original run owns the prompt. Follow its existing transcript exactly once.
    void replayAcceptedTurn({ segment, wire, signal, handlers: { ...handlers, onDone: finish }, skip: delivered, frame: replay() })
      .catch((failure: unknown) => {
        release();
        if (!signal.aborted) handlers.onError(new Error(redactError(failure)));
      });
  };
  if (cancelSignal?.aborted) stop();
  else cancelSignal?.addEventListener('abort', stop, { once: true });
  signal.addEventListener('abort', release, { once: true });
  try {
    return await segment({ wire, signal, handlers: {
      ...handlers, onError,
      onEvent: (event) => { delivered++; handlers.onEvent(event); },
      onDone: (events) => { if (!recovering) finish(events); },
    }, frame: (event) => {
      if (event.type === EventType.RUN_STARTED && event.runId === wire.runId) started = true;
      if (isAgUiTerminal(event)) terminal = true;
    } });
  } catch (error) {
    release();
    throw error;
  }
}

export function createChatTransport({ bridge, threadId, onReply, answer, failed, copy = () => ({ t: english, locale: 'en' }), ownWords = () => false }: {
  ownWords?: OwnWords; bridge: ChatRendererDelivery; threadId: string; onReply?: SpokenReply; answer?: LiveDocumentSlot; failed?: DeliveryError; copy?: () => Copy;
}) {
  const { cancel } = bridge;
  const progress = createChatProgress();
  const failure = createEngineFailure();
  let stopWork: Promise<void> | undefined;
  let spoken: ReturnType<typeof trackReply> | undefined;
  const segment = (params: SegmentInput): Promise<{ runId: string }> =>
    observeSegment({ bridge, answer, failed, t: copy().t, ...params, observeReply: (event) => {
      progress.observe(event);
      failure.observe(event);
      params.frame?.(event);
      if (shouldTrackReply(params.wire)) spoken?.(event);
      if (completedReply(event) || event.type === EventType.RUN_ERROR) spoken = undefined;
    } });
  const stopRun = (runId: string) => {
    spoken = undefined;
    progress.clear();
    stopWork ??= cancel({ runId }).catch((error: unknown) => {
      throw new Error(redactError(error));
    }).finally(() => { stopWork = undefined; });
    return stopWork;
  };

  const transport: ChatTransport = {
    startRun: async (input, handlers) => {
      await stopWork;
      const wire = startInput({ input, threadId: input.conversationId ?? threadId, copy: copy(), ownWords });
      spoken = onReply ? trackReply(wire, onReply) : undefined;
      failure.start(input.agentId ?? '');
      const stop = () => { void stopRun(wire.runId).catch((error: unknown) => { failed?.(error); }); };
      return startRecoverableTurn({ segment, wire, input, handlers, stop, replay: () => {
        spoken = onReply ? trackReply(wire, onReply) : undefined;
        return spoken;
      } });
    },
    stopRun,
    reattachRun: async (runId, handlers, options) => {
      await segment({
        wire: { ...emptyInput({ threadId, runId: crypto.randomUUID() }), parentRunId: runId },
        signal: options?.signal ?? new AbortController().signal, handlers,
      });
    },
    fetchRunStatus: async () => null,
  };

  return Object.assign(transport, { progress, failure });
}
