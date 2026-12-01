import { ConversationList, ConversationTitle, defaultConversationListHooks } from '@jini-ai/chat/react';
import type { useSessionChats } from '../hooks/use-session-chats.ts';
import { Glyph, IconButton } from './ShellChrome.tsx';

export interface DockControls {
  onExpand: () => void;
  onClose: () => void;
}

type Session = ReturnType<typeof useSessionChats>;
const untitled = 'New chat';

export function AssistantHeader({ session, busy, dock }: { session: Session; busy: boolean; dock?: DockControls }) {
  const { active, chats, create, rename, select } = session;
  const blocked = busy || session.loading;
  return (
    <header className="difm-chat-head">
      <div className="difm-chat-title">{active && <ConversationTitle title={active.title} displayTitle={active.title ?? untitled}
        onRename={(title) => rename({ id: active.id, title })} />}</div>
      {dock && <div className="difm-chat-head-actions">
        <ConversationList hooks={defaultConversationListHooks} triggerLabel="Chats" nativeTitle={false}
          conversations={chats.map((chat) => ({ ...chat, title: chat.title ?? untitled }))}
          activeConversationId={active?.id ?? null} onSelect={(id) => { if (!blocked) select({ id }); }} onCreate={create}
          onRename={(id, title) => rename({ id, title })} createDisabled={blocked || active?.messageCount === 0} />
        <a className="difm-icon-button" href="#/settings" aria-label="Assistant settings" title="Assistant settings">
          <Glyph name="settings-3-line" />
        </a>
        <IconButton label="Expand to Chat" icon="expand-diagonal-line" onClick={dock.onExpand} />
        <IconButton label="Close assistant" icon="close-line" onClick={dock.onClose} />
      </div>}
    </header>
  );
}

export function ChatHistory({ session, busy }: { session: Session; busy: boolean }) {
  const { active, chats, create, select, loading } = session;
  const blocked = busy || loading;
  return (
    <aside className="difm-chat-history" aria-label="Conversations">
      <button type="button" className="difm-button" onClick={create} disabled={blocked || active?.messageCount === 0}>
        <Glyph name="add-line" /> New chat
      </button>
      <ul className="difm-chat-history-list">
        {chats.map(({ id, title }) => (
          <li key={id}>
            <button type="button" title={title ?? untitled} aria-current={active?.id === id ? 'true' : undefined}
              disabled={blocked} onClick={() => select({ id })}>{title ?? untitled}</button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
