import { useCallback, useState } from 'react';
import type { ChatMessage } from '@jini-ai/chat/react';

interface SessionChat {
  id: string;
  title: string | null;
  messages: ChatMessage[];
}

function newChat(): SessionChat {
  return { id: crypto.randomUUID(), title: null, messages: [] };
}

/** Keeps the rendered transcripts in this window while switching between chats. */
export function useSessionChats() {
  const [chats, setChats] = useState(() => [newChat()]);
  const [activeId, setActiveId] = useState(() => chats[0]!.id);
  const active = chats.find(({ id }) => id === activeId) ?? chats[0]!;
  const setMessages = useCallback((messages: ChatMessage[]) => {
    setChats((current) => current.map((chat) => chat.id === activeId ? { ...chat, messages } : chat));
  }, [activeId]);

  function create() {
    const chat = newChat();
    setChats((current) => [chat, ...current]);
    setActiveId(chat.id);
  }

  function rename({ id, title }: { id: string; title: string }) {
    setChats((current) => current.map((chat) => chat.id === id ? { ...chat, title } : chat));
  }

  return { chats, active, setMessages, select: setActiveId, create, rename };
}
