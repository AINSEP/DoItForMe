import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@jini-ai/chat';
import type { ConversationBridge } from '../../contracts/bridge.ts';

type ChatSummary = Pick<Awaited<ReturnType<ConversationBridge['create']>>, 'id' | 'title' | 'messageCount'>;
interface Session {
  chats: readonly ChatSummary[];
  activeId: string | null;
  transcripts: Readonly<Partial<Record<string, ChatMessage[]>>>;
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
  useEffect(() => {
    if (!history?.onChanged) return;
    let current = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void history.list().then((chats) => {
        if (!current || request !== sequence) return;
        setSession((state) => {
          const ids = new Set(chats.map(({ id }) => id));
          const activeId = state.activeId && ids.has(state.activeId) ? state.activeId : null;
          const transcripts = Object.fromEntries(Object.entries(state.transcripts).filter(([id]) => ids.has(id)));
          return { chats, activeId, transcripts };
        });
      }).catch(() => { if (current) setError('Could not refresh your chats.'); });
    };
    const off = history.onChanged({ listener: refresh });
    return () => { current = false; off(); };
  }, [history]);
  return { session, setSession, loading, setLoading, error, setError };
}

function useChatActions({ history, state }: { history: ConversationBridge | undefined; state: ReturnType<typeof useInitialChats> }) {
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
  function select({ id }: { id: string }) {
    if (id === session.activeId) return;
    void change({ work: async () => {
      const messages = await history?.load({ conversationId: id }) ?? session.transcripts[id] ?? emptyMessages;
      setSession((current) => ({ ...current, activeId: id, transcripts: { ...current.transcripts, [id]: messages } }));
    } });
  }
  function create() {
    void change({ work: async () => {
      const chat = await history?.create() ?? localChat();
      setSession((current) => ({ ...current, chats: [chat, ...current.chats], activeId: chat.id }));
    } });
  }
  async function rename({ id, title }: { id: string; title: string }) {
    try {
      await history?.rename({ id, title });
      setSession((current) => ({ ...current, chats: current.chats.map((chat) => chat.id === id ? { ...chat, title } : chat) }));
      setError(null);
    } catch { setError('Could not rename the conversation.'); }
  }
  const remove = history?.remove;
  const trash = remove && ((id: string) => {
    if (!window.confirm('Move this conversation to Trash?')) return;
    void change({ work: async () => {
      await remove({ id });
      const chats = await history.list();
      if (id !== session.activeId) {
        setSession((current) => ({ ...current, chats }));
        return;
      }
      const first = chats[0] ?? await history.create();
      const messages = await history.load({ conversationId: first.id });
      setSession({ chats: chats.length ? chats : [first], activeId: first.id, transcripts: { [first.id]: messages } });
    } });
  });
  return { select, create, rename, trash };
}

export function useSessionChats({ history }: { history: ConversationBridge | undefined }) {
  const state = useInitialChats({ history });
  const { session: { chats, activeId, transcripts }, setSession, loading, error } = state;
  const actions = useChatActions({ history, state });
  const active = chats.find(({ id }) => id === activeId);
  useEffect(() => { if (history && activeId) sessionStorage.setItem('difm-active-chat', activeId); }, [history, activeId]);
  const setMessages = useCallback((messages: ChatMessage[]) => {
    if (activeId) setSession((current) => withMessages({ session: current, id: activeId, messages }));
  }, [activeId, setSession]);
  return { chats, active, messages: activeId ? transcripts[activeId] ?? emptyMessages : emptyMessages, setMessages, loading, error, ...actions };
}
