import { reportRendererFailure } from './failures.js';
import type { HistoryUi } from './PastChats.js';
import type { RedactDraft } from './chat-actions.js';
import { DraftProvenanceContext, useDraftProvenance, type DraftProvenance } from './draft-provenance.js';
import { heldTurn, savedId, useHeldUploads, type HeldMessage } from './held-queue.js';
import { forgetQueued, queueStorage } from './queue-storage.js';
import { failureCopy } from '../core/run-failure-i18n.js';
import { flushSync } from 'react-dom';
import { redactUserText, stopAnswerEventName, type SetupEngine } from '@difm/contracts';
import { nextTryTurn, type EngineFailure, type EngineFailureSource } from './engine-failure.js';
import { createContext, useEffect, useContext, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useChatPane, type UseChatPaneOptions, type UseChatPaneResult } from '@jini-ai/chat/react/chat-pane';
import { groupSurfaceUpdates } from '@difm/contracts';
import { MAX_CHAT_PROMPT_LENGTH } from '@difm/contracts';

export type { HeldMessage };
type QueueUi = Pick<HistoryUi, 'useT' | 'useI18n'>;
type RetryUi = QueueUi & { readEngines?: () => Promise<readonly SetupEngine[]> };
type Translate = ReturnType<QueueUi['useT']>;
export type ReadChatContext = () => NonNullable<Parameters<UseChatPaneResult['conversation']['sendMessage']>[1]>['context'];
/** The app answers with a goal follow-up for this chat, or nothing. Asking claims the try, so ask only when ready to send. */
export type GoalFollowUp = { next: (input: { conversationId: string }) => Promise<string | undefined>; onChanged: (listener: () => void) => () => void };
type Update = (change: (messages: readonly HeldMessage[]) => readonly HeldMessage[]) => void;

function useGoalFollowUp({ goals, conversationId, pane, submitting, send }: { goals?: GoalFollowUp; conversationId?: string;
  pane: { current: UseChatPaneResult | null }; submitting: { current: boolean }; send: (message: HeldMessage) => Promise<void> }) {
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (!goals || !conversationId) return undefined;
    const follow = async () => {
      const current = pane.current;
      if (!current || current.conversation.isStreaming || current.sendBlocker !== null || submitting.current) return;
      const text = await goals.next({ conversationId }).catch((error: unknown) => { reportRendererFailure(error, 'goals.next'); return undefined; });
      if (text) await sendRef.current({ id: 'goal-follow-up', text });
    };
    void follow();
    return goals.onChanged(() => void follow());
  }, [goals, conversationId, pane, submitting]);
}

type SendingPorts = { pane: { current: UseChatPaneResult | null };
  submitting: { current: boolean }; setSending: (sending: boolean) => void; readContext: ReadChatContext };
type Selection = UseChatPaneResult['selection'];
type Recovery = { retryTurn: boolean; continueQueue: boolean };
type UploadLedger = ReturnType<typeof useHeldUploads>['ledger'];

/** Tries the unanswered turn again. Whatever already ran for it is reported to the engine, never requested anew. */
function sendAgainWith({ pane, submitting, setSending, readContext }: SendingPorts) {
  return async ({ agentId, model, reasoning, acted, t }: { agentId: Selection['agentId']; model?: Selection['model'];
    reasoning?: Selection['reasoning']; acted: boolean; t: Translate }) => {
    const current = pane.current;
    if (!current || submitting.current || current.conversation.isStreaming) return;
    const turn = nextTryTurn({ messages: current.conversation.messages, acted, t });
    if (!turn) return;
    submitting.current = true;
    setSending(true);
    try {
      await current.conversation.sendMessage(turn.text, {
        agentId, attachments: turn.attachments, folders: turn.folders, secretRedaction: turn.secretRedaction,
        // The app is sending this retry on the person's behalf, so it does not carry composer origin.
        context: { model, reasoning, ...readContext(), origin: 'programmatic' },
      });
    } finally {
      submitting.current = false;
      setSending(false);
    }
  };
}

/** Retry stays on the engine, model and reasoning selected now. */
export function retryWith(ports: SendingPorts) {
  const sendAgain = sendAgainWith(ports);
  return async ({ acted, t }: { acted: boolean; t: Translate }) => {
    const current = ports.pane.current;
    if (!current || current.sendBlocker !== null) return;
    const { agentId, model, reasoning } = current.selection;
    await sendAgain({ agentId, model, reasoning, acted, t });
  };
}

function useQueueControls({ messages, update, redact, readContext, goals, conversationId }: { goals?: GoalFollowUp; conversationId?: string; readContext: ReadChatContext; messages: readonly HeldMessage[]; update: Update; redact?: RedactDraft }) {
  const pane = useRef<UseChatPaneResult | null>(null);
  const submitting = useRef(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [draftSize, setDraftSize] = useState(0);
  const [recovery, setRecovery] = useState<Recovery>({ retryTurn: false, continueQueue: false });
  const sendingPorts = { pane, submitting, setSending, readContext };
  const discard = (held: HeldMessage) => {
    const { id, release, conversationId: owner } = held;
    release?.();
    if (owner) forgetQueued({ conversationId: owner, id: savedId(held) });
    update((current) => current.filter((message) => message.id !== id));
  };
  async function send(message: HeldMessage) {
    const current = pane.current;
    if (!current || current.sendBlocker !== null || submitting.current || message.uploading) return;
    submitting.current = true;
    setSending(true);
    const { agentId, model, reasoning } = current.selection;
    try {
      // A held message keeps the mark it got when the person typed it; a goal follow-up never gets one.
      const context = { model, reasoning, ...readContext(), origin: message.origin };
      await current.conversation.sendMessage(message.text, { agentId, context, ...heldTurn(message),
        onAccepted: () => discard(message) });
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }
  useGoalFollowUp({ goals, conversationId, pane, submitting, send });
  return { pane, messages, update, discard, send, sending, redact, retry: retryWith(sendingPorts), takeOver: sendAgainWith(sendingPorts), failed, setFailed, draftSize, setDraftSize, recovery, setRecovery };
}

const QueueContext = createContext<ReturnType<typeof useQueueControls> | null>(null);

export function ChatQueueBoundary({ messages, update, children, redact, readContext, goals, conversationId, useQueue = useQueueControls }: { goals?: GoalFollowUp; conversationId?: string; readContext: ReadChatContext; useQueue?: typeof useQueueControls; messages: readonly HeldMessage[]; update: Update; children: ReactNode; redact?: RedactDraft }) {
  const controls = useQueue({ messages, update, redact, readContext, goals, conversationId });
  return <QueueContext.Provider value={controls}>{children}</QueueContext.Provider>;
}

/** Show the length note only once a turn gets close to the limit. */
const limitWarningAt = Math.floor(MAX_CHAT_PROMPT_LENGTH * 0.9);

function turnSize({ pane }: { pane: UseChatPaneResult }) {
  const draft = pane.composer.draft.trim();
  // A restored message is only sent on its own, so it takes none of the next turn's room.
  const queued = pane.queuedMessages.filter(({ restored }) => !restored).map(({ text }) => text);
  const joined = draft ? [...queued, draft].join('\n\n') : draft;
  return joined.length;
}

function useProtectedSend(pane: UseChatPaneResult, redact: RedactDraft | undefined, conversationId: UseChatPaneOptions['conversationId'], provenance: DraftProvenance | null) {
  const latest = useRef({ pane, conversationId });
  latest.current = { pane, conversationId };
  const preparing = useRef(false);
  return async (method: 'send' | 'sendAsNewMessage' | 'retrySend') => {
    if (preparing.current) return;
    const draft = pane.composer.draft;
    if (!draft.trim() || !redact) {
      provenance?.prepareSend(pane.composer);
      return pane[method]();
    }
    preparing.current = true;
    try {
      const safe = await redact(draft);
      const current = latest.current;
      if (current.conversationId !== conversationId || current.pane.composer.draft !== draft) return;
      provenance?.prepareSend(current.pane.composer, safe);
      if (safe !== draft) flushSync(() => current.pane.composer.setDraft(safe, { keepOrigin: true }));
      await latest.current.pane[method]();
    } catch (error) {
      // The draft remains available for a retry if the local bridge was interrupted.
      reportRendererFailure(error, 'Prepare an assistant message');
    } finally { preparing.current = false; }
  };
}

// Card-aware credential masking runs first; the shared exact-value scrubber runs on its output.
function composeRedaction(first: UseChatPaneOptions['redactUserText']): NonNullable<UseChatPaneOptions['redactUserText']> {
  return (input, options) => {
    const head = first ? first(input, options) : { text: input.text, secretRedacted: false, count: 0 };
    const tail = redactUserText({ text: head.text }, options);
    const count = head.count + tail.count;
    return { text: tail.text, secretRedacted: count > 0, count };
  };
}

/** A stop asked for from outside the pane does what the Stop button does, and only while it would show. */
export function useStopRequests(running: boolean, stop: () => void) {
  const answer = useEffectEvent(() => { if (running) stop(); });
  useEffect(() => {
    const listener = () => answer();
    window.addEventListener(stopAnswerEventName, listener);
    return () => window.removeEventListener(stopAnswerEventName, listener);
  }, []);
}

/** A replayed turn repeats whatever ran for it, so Jini's Retry turn is offered only when nothing did. */
const ranSteps = (pane: UseChatPaneResult) =>
  Boolean(pane.conversation.messages.at(-1)?.events?.some((event) => event.kind === 'tool_use'));

/** Offers Jini's ways out of a stopped or failed reply to the app's own buttons. */
function useRecovery(pane: UseChatPaneResult, setRecovery: ((recovery: Recovery) => void) | undefined) {
  const retryTurn = Boolean(pane.retryTurn) && !ranSteps(pane);
  // A refused queued batch keeps Jini's own button, beside the error that explains it.
  const continueQueue = Boolean(pane.continueQueue) && !pane.queuedBatchPaused;
  useEffect(() => { setRecovery?.({ retryTurn, continueQueue }); }, [retryTurn, continueQueue, setRecovery]);
}

/** A pane that is replaced hands its waiting messages to the app, which outlives it. */
function useCarriedQueue(pane: UseChatPaneResult, ledger: UploadLedger, update: Update | undefined, conversationId?: string) {
  const latest = useRef({ waiting: pane.queuedMessages, update, conversationId });
  latest.current = { waiting: pane.queuedMessages, update, conversationId };
  // A layout cleanup runs before the pane's own cleanup aborts the uploads.
  useLayoutEffect(() => () => { if (latest.current.update) ledger.carry(latest.current.waiting, latest.current.update, latest.current.conversationId); }, [ledger]);
}

/** What the app keeps about the pane's queue: who owns each upload, what survives the pane, and what can be offered. */
function useQueueBridge(pane: UseChatPaneResult, ledger: UploadLedger, queue: ReturnType<typeof useQueueControls> | null, conversationId?: string | null) {
  // A restored message was not queued here: it takes no running upload and is nobody's typed words.
  useEffect(() => { ledger.noteQueued(pane.queuedMessages.filter(({ restored }) => !restored)); }, [ledger, pane.queuedMessages]);
  useCarriedQueue(pane, ledger, queue?.update, conversationId ?? undefined);
  useRecovery(pane, queue?.setRecovery);
}

/**
 * A message the app holds is also in storage, so a new pane restores a second copy of it. That copy stays hidden
 * for the life of the pane, also after the held one is sent or discarded.
 */
function useHeldCopiesHidden(pane: UseChatPaneResult, held: readonly HeldMessage[] = []): UseChatPaneResult {
  const hidden = useRef(new Set<string>()).current;
  for (const message of held) hidden.add(savedId(message));
  const queuedMessages = pane.queuedMessages.filter((input) => !(input.restored && hidden.has(savedId(input))));
  return { ...pane, queuedMessages, queuedPrompt: queuedMessages.map(({ text }) => text).join('\n\n') || null };
}

/** A restored message was not typed here, whatever its words. */
function useQueuedProvenance(pane: UseChatPaneResult, conversationId: UseChatPaneOptions['conversationId']) {
  const provenance = useDraftProvenance(pane.composer, conversationId);
  useEffect(() => { provenance?.noteQueued(pane.queuedMessages.filter(({ restored }) => !restored)); }, [provenance, pane.queuedMessages]);
  return provenance;
}

/** The app draws Retry turn and Continue queue itself. A refused batch keeps Jini's Continue beside its error. */
const appRecovery = (pane: UseChatPaneResult) =>
  ({ retryTurn: undefined, continueQueue: pane.queuedBatchPaused ? pane.continueQueue : undefined });

/** Tells the app whether the reply failed, and how much of the next turn's limit is taken. */
function useTurnReport(pane: UseChatPaneResult, queue: ReturnType<typeof useQueueControls> | null) {
  const setFailed = queue?.setFailed;
  const failed = Boolean(pane.conversation.error && !pane.conversation.sendError);
  useEffect(() => { setFailed?.(failed); }, [failed, setFailed]);
  const size = turnSize({ pane });
  const setDraftSize = queue?.setDraftSize;
  useEffect(() => { setDraftSize?.(size); }, [size, setDraftSize]);
  return size;
}

export function useDesktopChatPane(options: UseChatPaneOptions): UseChatPaneResult {
  const queue = useContext(QueueContext);
  const firstRedaction = options.redactUserText;
  const redact = useMemo(() => composeRedaction(firstRedaction), [firstRedaction]);
  const { ledger, uploadAttachments } = useHeldUploads(options.uploadAttachments);
  const stored = useChatPane({ ...options, queueStorage, redactUserText: redact, ...(uploadAttachments && { uploadAttachments }) });
  const pane = useHeldCopiesHidden(stored, queue?.messages);
  useQueueBridge(stored, ledger, queue, options.conversationId);
  const provenance = useQueuedProvenance(stored, options.conversationId);
  const size = useTurnReport(pane, queue);
  const protectedSend = useProtectedSend(pane, queue?.redact, options.conversationId, provenance);
  const messages = useMemo(() => groupSurfaceUpdates({ messages: pane.conversation.messages }), [pane.conversation.messages]);
  if (!queue) return { ...pane, conversation: { ...pane.conversation, messages } };
  queue.pane.current = pane;
  const blocked = size > MAX_CHAT_PROMPT_LENGTH || queue.sending;
  const send = async () => { if (!blocked) await protectedSend('send'); };
  return { ...pane, ...appRecovery(pane), send, interruptSend: () => void send(), canSend: pane.canSend && !blocked,
    sendAsNewMessage: () => protectedSend('sendAsNewMessage'), retrySend: () => protectedSend('retrySend'),
    sendBlocker: blocked ? null : pane.sendBlocker,
    conversation: { ...pane.conversation, messages },
  };
}

/** The first other engine that is installed and signed in, looked up only once a reply has failed for its engine. */
function useOtherEngine(failure: EngineFailure | null, readEngines: RetryUi['readEngines']) {
  const [found, setFound] = useState<{ failure: EngineFailure; engine?: SetupEngine }>();
  const reader = useRef(readEngines);
  reader.current = readEngines;
  useEffect(() => {
    const read = reader.current;
    if (!failure || !read) return undefined;
    let live = true;
    void read().then((engines) => {
      if (live) setFound({ failure, engine: engines.find(({ id, status }) => status === 'ok' && id !== failure.agentId) });
    }).catch((error: unknown) => { reportRendererFailure(error, 'workspace.setup.engines'); });
    return () => { live = false; };
  }, [failure]);
  return found && found.failure === failure ? found.engine : undefined;
}

const noFailure = { subscribe: () => () => {}, get: () => null };

export function ChatRetry({ busy, ui, failure = noFailure, useOtherEngineHook = useOtherEngine }: {
  busy: boolean; ui: RetryUi; failure?: Pick<EngineFailureSource, 'subscribe' | 'get'>; useOtherEngineHook?: typeof useOtherEngine;
}) {
  const t = ui.useT();
  const queue = useContext(QueueContext);
  const current = useSyncExternalStore(failure.subscribe, failure.get, failure.get);
  const shown = !busy && queue?.failed ? queue : null;
  const engine = useOtherEngineHook(shown ? current : null, ui.readEngines);
  if (!shown) return !busy && queue ? <QueueRecovery queue={queue} t={t} /> : null;
  return <>
    <QueueRecovery queue={shown} t={t} />
    <FailedReplyActions queue={shown} failure={current} engine={engine} t={t} />
  </>;
}

function FailedReplyActions({ queue, failure, engine, t }: {
  queue: ReturnType<typeof useQueueControls>; failure: EngineFailure | null; engine?: SetupEngine; t: Translate;
}) {
  return <>
    <button className="difm-button" type="button" disabled={queue.sending} onClick={() => void queue.retry({ acted: failure?.acted ?? false, t })}>{t('Retry')}</button>
    {failure && engine && <button className="difm-button" type="button" disabled={queue.sending} onClick={() => void queue.takeOver({ agentId: engine.id, acted: failure.acted, t })}>
      {t('Continue with {engine}', { engine: engine.name })}
    </button>}
  </>;
}

function QueueRecovery({ queue, t }: { queue: ReturnType<typeof useQueueControls>; t: Translate }) {
  const { recovery, failed, sending, pane } = queue;
  return <>
    {recovery.retryTurn && !failed && <button className="difm-button" type="button" disabled={sending}
      onClick={() => pane.current?.retryTurn?.()}>{t('Retry turn')}</button>}
    {recovery.continueQueue && <button className="difm-button" type="button" disabled={sending}
      onClick={() => pane.current?.continueQueue?.()}>{t('Continue queue')}</button>}
  </>;
}

function ChatLengthNote({ size, ui }: { size: number; ui: QueueUi }) {
  const { t, locale } = ui.useI18n();
  if (size < limitWarningAt) return null;
  return <p className="difm-chat-input-limit" role="status" data-over={size > MAX_CHAT_PROMPT_LENGTH || undefined}>
    {t('Up to {count} characters per turn, including queued messages.', { count: MAX_CHAT_PROMPT_LENGTH.toLocaleString(locale) })}
  </p>;
}

export function ChatQueueFooter({ busy, ui }: { busy: boolean; ui: QueueUi }) {
  const t = ui.useT();
  const queue = useContext(QueueContext);
  const locked = busy || queue?.sending;
  return <>
    {queue?.messages.map((message) => <div className="difm-chat-held" key={message.id}>
      <div><strong role="status">{t('Queued message kept from before')}</strong><p>{message.text}</p>
        {Boolean(message.uploading) && <p role="status">{t(failureCopy.uploadPending)}</p>}
        {message.uploadLost && <p role="alert">{t(failureCopy.uploadLost)}</p>}</div>
      <div className="difm-chat-held-actions">
        <button className="difm-button" type="button" disabled={locked || Boolean(message.uploading)} onClick={() => void queue.send(message)}>{t('Send')}</button>
        <button className="difm-button" type="button" disabled={queue.sending} onClick={() => queue.discard(message)}>{t('Discard')}</button>
      </div>
    </div>)}
    <ChatLengthNote ui={ui} size={queue?.draftSize ?? 0} />
  </>;
}
