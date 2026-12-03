import { currentAssistantContext } from '../assistant-context.ts';
import { flushSync } from 'react-dom';
import { redactUserText } from '../../contracts/redaction.ts';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { useI18n, useT } from '@jini-ai/ui';
import { createContext, useEffect, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useChatPane, type UseChatPaneOptions, type UseChatPaneResult } from '@jini-ai/chat/react/chat-pane';
import { groupSurfaceUpdates } from '../../contracts/chat-ui-events.ts';
import { readViewerContext } from '../../features/files/renderer/index.ts';
import { readWorkspaceContext } from '../../contracts/workspace-context.ts';
import { MAX_CHAT_PROMPT_LENGTH } from '../../contracts/bridge.ts';

export type HeldMessage = { id: string; text: string };
type Update = (change: (messages: readonly HeldMessage[]) => readonly HeldMessage[]) => void;

function useQueueControls({ messages, update, redact }: { messages: readonly HeldMessage[]; update: Update; redact?: ChatBridge['redact'] }) {
  const pane = useRef<UseChatPaneResult | null>(null);
  const submitting = useRef(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [draftSize, setDraftSize] = useState(0);
  const retry = async () => {
    const current = pane.current;
    if (!current || submitting.current || current.conversation.isStreaming || current.sendBlocker !== null) return;
    const user = current.conversation.messages.findLast(({ role }) => role === 'user');
    if (!user) return;
    const { agentId, model, reasoning } = current.selection;
    const workspace = readWorkspaceContext(location.hash, readViewerContext(location.hash));
    submitting.current = true;
    setSending(true);
    try {
      await current.conversation.sendMessage(user.content, {
        agentId, attachments: user.attachments, secretRedaction: user.secretRedaction,
        context: { model, reasoning, ...currentAssistantContext(), workspace: { ...(workspace ?? { page: 'chat' }), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } },
      });
    } finally {
      submitting.current = false;
      setSending(false);
    }
  };
  const discard = ({ id }: { id: string }) => update((current) => current.filter((message) => message.id !== id));
  async function send(message: HeldMessage) {
    const current = pane.current;
    if (!current || current.sendBlocker !== null || submitting.current) return;
    submitting.current = true;
    setSending(true);
    const { agentId, model, reasoning } = current.selection;
    try {
      await current.conversation.sendMessage(message.text, { agentId, context: { model, reasoning, ...currentAssistantContext(), workspace: readWorkspaceContext(location.hash, readViewerContext(location.hash)) },
        onAccepted: () => discard(message) });
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }
  return { pane, messages, update, discard, send, sending, redact, retry, failed, setFailed, draftSize, setDraftSize };
}

const QueueContext = createContext<ReturnType<typeof useQueueControls> | null>(null);

export function ChatQueueBoundary({ messages, update, children, redact }: { messages: readonly HeldMessage[]; update: Update; children: ReactNode; redact?: ChatBridge['redact'] }) {
  const controls = useQueueControls({ messages, update, redact });
  return <QueueContext.Provider value={controls}>{children}</QueueContext.Provider>;
}

/** Show the length note only once a turn gets close to the limit. */
const limitWarningAt = Math.floor(MAX_CHAT_PROMPT_LENGTH * 0.9);

function turnSize({ pane }: { pane: UseChatPaneResult }) {
  const draft = pane.composer.draft.trim();
  const joined = pane.queuedPrompt && draft ? `${pane.queuedPrompt}\n\n${draft}` : draft;
  return joined.length;
}

function useProtectedSend(pane: UseChatPaneResult, redact: ChatBridge['redact'], conversationId: UseChatPaneOptions['conversationId']) {
  const latest = useRef({ pane, conversationId });
  latest.current = { pane, conversationId };
  const preparing = useRef(false);
  return async (method: 'send' | 'sendAsNewMessage' | 'retrySend') => {
    if (preparing.current) return;
    const draft = pane.composer.draft;
    if (!draft.trim() || !redact) return pane[method]();
    preparing.current = true;
    try {
      const safe = await redact(draft);
      const current = latest.current;
      if (current.conversationId !== conversationId || current.pane.composer.draft !== draft) return;
      if (safe !== draft) flushSync(() => current.pane.composer.setDraft(safe));
      await latest.current.pane[method]();
    } catch {
      // The draft remains available for a retry if the local bridge was interrupted.
      console.error('Could not prepare the assistant message.');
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

export function useDesktopChatPane(options: UseChatPaneOptions): UseChatPaneResult {
  const queue = useContext(QueueContext);
  const firstRedaction = options.redactUserText;
  const redact = useMemo(() => composeRedaction(firstRedaction), [firstRedaction]);
  const pane = useChatPane({ ...options, redactUserText: redact });
  const setFailed = queue?.setFailed;
  const failed = Boolean(pane.conversation.error && !pane.conversation.sendError);
  useEffect(() => { setFailed?.(failed); }, [failed, setFailed]);
  const size = turnSize({ pane });
  const setDraftSize = queue?.setDraftSize;
  useEffect(() => { setDraftSize?.(size); }, [size, setDraftSize]);
  const protectedSend = useProtectedSend(pane, queue?.redact, options.conversationId);
  const messages = useMemo(() => groupSurfaceUpdates({ messages: pane.conversation.messages }), [pane.conversation.messages]);
  if (!queue) return { ...pane, conversation: { ...pane.conversation, messages } };
  queue.pane.current = pane;
  const blocked = size > MAX_CHAT_PROMPT_LENGTH || queue.sending;
  const send = async () => { if (!blocked) await protectedSend('send'); };
  return { ...pane, send, interruptSend: () => void send(), canSend: pane.canSend && !blocked,
    sendAsNewMessage: () => protectedSend('sendAsNewMessage'), retrySend: () => protectedSend('retrySend'),
    sendBlocker: blocked ? null : pane.sendBlocker,
    conversation: { ...pane.conversation, messages, cancel: () => {
      const held = pane.queuedMessages.map(({ id, text }) => ({ id, text }));
      if (held.length) {
        queue.update((current) => [...current, ...held]);
        pane.cancelQueued();
      }
      pane.conversation.cancel();
    } },
  };
}

export function ChatRetry({ busy }: { busy: boolean }) {
  const t = useT();
  const queue = useContext(QueueContext);
  if (busy || !queue?.failed) return null;
  return <button className="difm-button" type="button" disabled={queue.sending} onClick={() => void queue.retry()}>{t('Retry')}</button>;
}

function ChatLengthNote({ size }: { size: number }) {
  const { t, locale } = useI18n();
  if (size < limitWarningAt) return null;
  return <p className="difm-chat-input-limit" role="status" data-over={size > MAX_CHAT_PROMPT_LENGTH || undefined}>
    {t('Up to {count} characters per turn, including queued messages.', { count: MAX_CHAT_PROMPT_LENGTH.toLocaleString(locale) })}
  </p>;
}

export function ChatQueueFooter({ busy }: { busy: boolean }) {
  const t = useT();
  const queue = useContext(QueueContext);
  const locked = busy || queue?.sending;
  return <>
    {queue?.messages.map((message) => <div className="difm-chat-held" key={message.id}>
      <div><strong role="status">{t('Queued message held after Stop')}</strong><p>{message.text}</p></div>
      <div className="difm-chat-held-actions">
        <button className="difm-button" type="button" disabled={locked} onClick={() => void queue.send(message)}>{t('Send')}</button>
        <button className="difm-button" type="button" disabled={queue.sending} onClick={() => queue.discard(message)}>{t('Discard')}</button>
      </div>
    </div>)}
    <ChatLengthNote size={queue?.draftSize ?? 0} />
  </>;
}
