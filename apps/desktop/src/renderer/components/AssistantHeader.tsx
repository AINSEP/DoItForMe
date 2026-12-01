import { ConversationList, ConversationTitle, defaultConversationListHooks } from '@jini-ai/chat/react';
import type { useSessionChats } from '../hooks/use-session-chats.ts';
import { Glyph, IconButton } from './ShellChrome.tsx';

export interface DockControls {
  onExpand: () => void;
  onClose: () => void;
}

export interface HistoryControls {
  open: boolean;
  toggle: () => void;
}

type Session = ReturnType<typeof useSessionChats>;
const untitled = 'New chat';
const historyId = 'difm-chat-history';

function ChatPageActions({ create, disabled, history }: { create: () => void; disabled: boolean; history: HistoryControls }) {
  const label = history.open ? 'Hide conversations' : 'Show conversations';
  return <div className="difm-chat-head-actions">
    <button type="button" className="difm-icon-button" aria-label="New chat" title="New chat" onClick={create} disabled={disabled}>
      <Glyph name="edit-box-line" />
    </button>
    <button type="button" className="difm-icon-button" aria-label={label} title={label} aria-expanded={history.open}
      aria-controls={historyId} onClick={history.toggle}>
      <Glyph name="layout-right-line" />
    </button>
  </div>;
}

function DockChatActions({ dock, session, blocked, createDisabled }: {
  dock: DockControls; session: Session; blocked: boolean; createDisabled: boolean;
}) {
  const { active, chats, create, rename, select } = session;
  return <div className="difm-chat-head-actions">
    <ConversationList hooks={defaultConversationListHooks} triggerLabel="Chats" nativeTitle={false}
      conversations={chats.map((chat) => ({ ...chat, title: chat.title ?? untitled }))}
      activeConversationId={active?.id ?? null} onSelect={(id) => { if (!blocked) select({ id }); }} onCreate={create}
      onRename={(id, title) => rename({ id, title })} createDisabled={createDisabled} />
    <a className="difm-icon-button" href="#/settings" aria-label="Assistant settings" title="Assistant settings">
      <Glyph name="settings-3-line" />
    </a>
    <IconButton label="Expand to Chat" icon="expand-diagonal-line" onClick={dock.onExpand} />
    <IconButton label="Close assistant" icon="close-line" onClick={dock.onClose} />
  </div>;
}

export function AssistantHeader({ session, busy, dock, history }: {
  session: Session; busy: boolean; dock?: DockControls; history?: HistoryControls;
}) {
  const { active, create, rename } = session;
  const blocked = busy || session.loading;
  const createDisabled = blocked || active?.messageCount === 0;
  return <header className="difm-chat-head">
    <div className="difm-chat-title">{active && <ConversationTitle title={active.title} displayTitle={active.title ?? untitled}
      onRename={(title) => rename({ id: active.id, title })} />}</div>
    {history && <ChatPageActions history={history} create={create} disabled={createDisabled} />}
    {dock && <DockChatActions dock={dock} session={session} blocked={blocked} createDisabled={createDisabled} />}
  </header>;
}

export function ChatHistory({ session, busy, open }: { session: Session; busy: boolean; open: boolean }) {
  const { active, chats, create, select, loading } = session;
  const blocked = busy || loading;
  return (
    <aside className="difm-chat-history" id={historyId} aria-label="Conversations" hidden={!open}>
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
