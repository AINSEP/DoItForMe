import { chatTitle } from '../core/chat-title.js';
import { recordFailureCopy } from './failures.js';
import { pruneQueues } from './queue-storage.js';
import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { ChatMessage } from '@jini-ai/chat';
import type { SessionHistory, RedactDraft } from './chat-actions.js';

type Summary = Awaited<ReturnType<SessionHistory['start']>>;
type ChatSummary = Pick<Summary, 'id' | 'title' | 'messageCount'> & Partial<Pick<Summary, 'updatedAt'>>;
interface Session {
  chats: readonly ChatSummary[];
  activeId: string | null;
  transcriptRevision?: number;
  transcripts: Readonly<Partial<Record<string, ChatMessage[]>>>;
  sample?: { id: string; prompt: string };
}

const loadFailed = 'Could not load your chats.';
const refreshFailed = 'Could not refresh your chats.';
const emptyMessages: ChatMessage[] = [];
const emptySession: Session = { chats: [], activeId: null, transcripts: {} };
const localChat = (): ChatSummary => ({ id: crypto.randomUUID(), title: null, messageCount: 0 });

function withMessages({ session, id, messages }: { session: Session; id: string; messages: ChatMessage[] }): Session {
  if (session.transcripts[id] === messages) return session;
  const title = chatTitle(messages.find((message) => message.role === 'user')?.content ?? '');
  return {
    ...session,
    transcripts: { ...session.transcripts, [id]: messages },
    chats: session.chats.map((chat) => chat.id === id ? { ...chat, messageCount: messages.length, title: chat.title ?? (title || null) } : chat),
  };
}

/** What to do with a requested draft. An empty one is a bare "new chat", which follows the New chat button. */
export function sampleStep({ prompt, busy, loading, empty }: { prompt: string; busy: boolean; loading: boolean; empty: boolean }) {
  if (loading) return 'wait';
  if (!prompt && (busy || empty)) return 'skip';
  return busy ? 'wait' : 'create';
}

/** Reloads the list whenever the store says it changed. `refreshNow` lets the person ask for the same reload. */
function useChatRefresh({ history, setSession, setError, refreshNow }: {
  history: SessionHistory | undefined; refreshNow: RefObject<() => void>;
  setSession: Dispatch<SetStateAction<Session>>; setError: Dispatch<SetStateAction<string | null>>;
}) {
  useEffect(() => {
    if (!history?.onChanged) return;
    let current = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void history.list().then((chats) => {
        if (!current || request !== sequence) return;
        pruneQueues(chats);
        // Only the refresh's own notice goes; a failed rename or open is still true.
        setError((shown) => shown === refreshFailed ? null : shown);
        setSession((state) => {
          const ids = new Set(chats.map(({ id }) => id));
          const activeId = state.activeId && ids.has(state.activeId) ? state.activeId : null;
          const transcripts = Object.fromEntries(Object.entries(state.transcripts).filter(([id]) => ids.has(id)));
          return { chats, activeId, transcripts };
        });
      }).catch((error: unknown) => { if (current) setError(recordFailureCopy(error, refreshFailed)); });
    };
    refreshNow.current = refresh;
    const off = history.onChanged({ listener: refresh });
    return () => { current = false; off(); };
  }, [history, setSession, setError, refreshNow]);
}

function useInitialChats({ history }: { history: SessionHistory | undefined }) {
  const [session, setSession] = useState<Session>(() => {
    if (history) return emptySession;
    const chat = localChat();
    return { ...emptySession, chats: [chat], activeId: chat.id };
  });
  const [loading, setLoading] = useState(Boolean(history));
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const refreshNow = useRef(() => {});
  useEffect(() => {
    if (!history) return;
    let current = true;
    async function loadInitial({ store }: { store: SessionHistory }) {
      const list = await store.list();
      if (!current) return;
      pruneQueues(list);
      const selectedId = sessionStorage.getItem('difm-active-chat');
      const first = list.find(({ id }) => id === selectedId) ?? list[0] ?? await store.start();
      const messages = await store.load({ conversationId: first.id });
      if (current) setSession({ chats: list.length ? list : [first], activeId: first.id, transcripts: { [first.id]: messages } });
    }
    void loadInitial({ store: history })
      .catch((error: unknown) => { if (current) setError(recordFailureCopy(error, loadFailed)); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [history, attempt]);
  useChatRefresh({ history, setSession, setError, refreshNow });
  // Clearing the notice takes the button away, so one failure can only be retried once at a time.
  function retryFor(shown: string | null) {
    if (shown === loadFailed) return () => { setError(null); setLoading(true); setAttempt((value) => value + 1); };
    if (shown === refreshFailed) return () => { setError(null); refreshNow.current(); };
    return undefined;
  }
  return { session, setSession, loading, setLoading, error, setError, retry: retryFor(error) };
}

function trashAction({ history, activeId, setSession, change }: {
  history: SessionHistory | undefined; activeId: string | null;
  setSession: ReturnType<typeof useInitialChats>['setSession'];
  change: (input: { work: () => Promise<void> }) => Promise<void>;
}) {
  if (!history?.moveToTrash) return undefined;
  const bridge = history;
  const remove = history.moveToTrash;
  // Callers confirm with translated copy before moving a chat to the shared Trash.
  return (id: string) => {
    void change({ work: async () => {
      await remove({ id });
      const chats = await bridge.list();
      pruneQueues(chats);
      if (id !== activeId) {
        setSession((current) => ({ ...current, chats }));
        return;
      }
      const first = chats[0] ?? await bridge.start();
      const messages = await bridge.load({ conversationId: first.id });
      setSession({ chats: chats.length ? chats : [first], activeId: first.id, transcripts: { [first.id]: messages } });
    } });
  };
}

function useChatActions({ history, state, redact }: { history: SessionHistory | undefined; redact?: RedactDraft; state: ReturnType<typeof useInitialChats> }) {
  const { session, setSession, loading, setLoading, setError } = state;
  const changing = useRef(false);
  async function change({ work }: { work: () => Promise<void> }) {
    if (loading || changing.current) return;
    changing.current = true;
    setLoading(true);
    setError(null);
    try { await work(); }
    catch (error) { setError(recordFailureCopy(error, 'Could not open the conversation.')); }
    finally { changing.current = false; setLoading(false); }
  }
  function select({ id, refresh = false }: { id: string; refresh?: boolean }) {
    if (id === session.activeId && !refresh) return;
    void change({ work: async () => {
      const known = session.chats.some((chat) => chat.id === id);
      const chats = known ? undefined : await history?.list();
      if (!known && !chats?.some((chat) => chat.id === id)) throw new Error('This chat is unavailable.');
      const cached = refresh ? undefined : session.transcripts[id];
      const messages = cached ?? await history?.load({ conversationId: id }) ?? emptyMessages;
      setSession((current) => withMessages({ session: { ...current, chats: chats ?? current.chats, activeId: id,
        transcriptRevision: (current.transcriptRevision ?? 0) + Number(refresh) }, id, messages }));
    } });
  }
  function create(draft?: string) {
    void change({ work: async () => {
      const chat = await history?.start() ?? localChat();
      setSession((current) => ({
        ...current, chats: [chat, ...current.chats], activeId: chat.id,
        sample: draft ? { id: chat.id, prompt: draft } : undefined,
      }));
    } });
  }
  async function rename({ id, title: input }: { id: string; title: string }) {
    try {
      const title = await redact?.(input) ?? input;
      await history?.changeTitle({ id, title });
      setSession((current) => ({ ...current, chats: current.chats.map((chat) => chat.id === id ? { ...chat, title } : chat) }));
      setError(null);
    } catch (error) { setError(recordFailureCopy(error, 'Could not rename the conversation.')); }
  }
  const trash = trashAction({ history, activeId: session.activeId, setSession, change });
  return { select, create: () => create(), createSample: (prompt: string) => create(prompt), rename, trash };
}

export function useSessionChats({ history, redact }: { history: SessionHistory | undefined; redact?: RedactDraft }) {
  const state = useInitialChats({ history });
  const { session: { chats, activeId, transcripts, transcriptRevision }, setSession, loading, error } = state;
  const actions = useChatActions({ history, state, redact });
  const active = chats.find(({ id }) => id === activeId);
  useEffect(() => { if (history && activeId) sessionStorage.setItem('difm-active-chat', activeId); }, [history, activeId]);
  const setMessages = useCallback((messages: ChatMessage[]) => {
    if (activeId) setSession((current) => withMessages({ session: current, id: activeId, messages }));
  }, [activeId, setSession]);
  const sample = state.session.sample;
  const clearSample = () => setSession((current) => current.sample === sample ? { ...current, sample: undefined } : current);
  return { chats, active, transcriptRevision: transcriptRevision ?? 0, sample: sample?.id === activeId ? sample : undefined, clearSample,
    messages: activeId ? transcripts[activeId] ?? emptyMessages : emptyMessages, setMessages, loading, error, retry: state.retry, ...actions };
}
