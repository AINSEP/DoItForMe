import { chatTitle } from '../core/chat-title.js';
import type { ChatMessage } from '@jini-ai/chat';
import type { SessionHistory } from './chat-actions.js';
import type { SessionDependencies } from './session-dependencies.js';

type Summary = Awaited<ReturnType<SessionHistory['start']>>;
type ChatSummary = Pick<Summary, 'id' | 'title' | 'messageCount'> & Partial<Pick<Summary, 'updatedAt'>>;
export interface Session {
  chats: readonly ChatSummary[];
  activeId: string | null;
  transcriptRevision?: number;
  transcripts: Readonly<Partial<Record<string, ChatMessage[]>>>;
  sample?: { id: string; prompt: string };
}

export const emptyMessages: ChatMessage[] = [];
export const emptySession: Session = { chats: [], activeId: null, transcripts: {} };
export const localChat = ({ newId }: SessionDependencies): ChatSummary => ({ id: newId(), title: null, messageCount: 0 });

export function withMessages({ session, id, messages }: { session: Session; id: string; messages: ChatMessage[] }): Session {
  if (session.transcripts[id] === messages) return session;
  const title = chatTitle(messages.find((message) => message.role === 'user')?.content ?? '');
  return {
    ...session,
    transcripts: { ...session.transcripts, [id]: messages },
    chats: session.chats.map((chat) => chat.id === id ? { ...chat, messageCount: messages.length, title: chat.title ?? (title || null) } : chat),
  };
}

export function refreshSession(state: Session, chats: Session['chats']): Session {
  const ids = new Set(chats.map(({ id }) => id));
  const activeId = state.activeId && ids.has(state.activeId) ? state.activeId : null;
  const transcripts = Object.fromEntries(Object.entries(state.transcripts).filter(([id]) => ids.has(id)));
  return { ...state, chats, activeId, transcripts };
}
