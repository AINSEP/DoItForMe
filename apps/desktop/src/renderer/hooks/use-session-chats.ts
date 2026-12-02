import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@jini-ai/chat';
import type { ChatBridge, ConversationBridge } from '../../contracts/bridge.ts';

type ChatSummary = Pick<Awaited<ReturnType<ConversationBridge['create']>>, 'id' | 'title' | 'messageCount'>;
interface Session {
  chats: readonly ChatSummary[];
  activeId: string | null;
  transcriptRevision?: number;
  transcripts: Readonly<Partial<Record<string, ChatMessage[]>>>;
  sample?: { id: string; prompt: string };
}

const emptyMessages: ChatMessage[] = [];
const emptySession: Session = { chats: [], activeId: null, transcripts: {} };
const localChat = (): ChatSummary => ({ id: crypto.randomUUID(), title: null, messageCount: 0 });

function withMessages({ session, id, messages }: { session: Session; id: string; messages: ChatMessage[] }): Session {
  if (session.transcripts[id] === messages) return session;
  const title = messages.find((message) => message.role === 'user')?.content.trim().split('\n', 1)[0]?.slice(0, 60);
  return {
    ...session,
    transcripts: { ...session.transcripts, [id]: messages },
    chats: session.chats.map((chat) => chat.id === id ? { ...chat, messageCount: messages.length, title: chat.title ?? (title || null) } : chat),
  };
}

function useInitialChats({ history }: { history: ConversationBridge | undefined }) {
  const [session, setSession] = useState<Session>(() => {
    if (history) return emptySession;
    const chat = localChat();
    return { ...emptySession, chats: [chat], activeId: chat.id };
  });
  const [loading, setLoading] = useState(Boolean(history));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!history) return;
    let current = true;
    async function loadInitial({ store }: { store: ConversationBridge }) {
      const list = await store.list();
      if (!current) return;
      const selectedId = sessionStorage.getItem('difm-active-chat');
      const first = list.find(({ id }) => id === selectedId) ?? list[0] ?? await store.create();
      const messages = await store.load({ conversationId: first.id });
      if (current) setSession({ chats: list.length ? list : [first], activeId: first.id, transcripts: { [first.id]: messages } });
    }
    void loadInitial({ store: history })
      .catch(() => { if (current) setError('Could not load your chats.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [history]);
  return { session, setSession, loading, setLoading, error, setError };
}

function useChatActions({ history, state, redact }: { history: ConversationBridge | undefined; redact?: ChatBridge['redact']; state: ReturnType<typeof useInitialChats> }) {
  const { session, setSession, loading, setLoading, setError } = state;
  const changing = useRef(false);
  async function change({ work }: { work: () => Promise<void> }) {
    if (loading || changing.current) return;
    changing.current = true;
    setLoading(true);
    setError(null);
    try { await work(); }
    catch { setError('Could not open the conversation.'); }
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
      const chat = await history?.create() ?? localChat();
      setSession((current) => ({
        ...current, chats: [chat, ...current.chats], activeId: chat.id,
        sample: draft ? { id: chat.id, prompt: draft } : undefined,
      }));
    } });
  }
  async function rename({ id, title: input }: { id: string; title: string }) {
    try {
      const title = await redact?.(input) ?? input;
      await history?.rename({ id, title });
      setSession((current) => ({ ...current, chats: current.chats.map((chat) => chat.id === id ? { ...chat, title } : chat) }));
      setError(null);
    } catch { setError('Could not rename the conversation.'); }
  }
  return { select, create: () => create(), createSample: (prompt: string) => create(prompt), rename };
}

export function useSessionChats({ history, redact }: { history: ConversationBridge | undefined; redact?: ChatBridge['redact'] }) {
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
    messages: activeId ? transcripts[activeId] ?? emptyMessages : emptyMessages, setMessages, loading, error, ...actions };
}
