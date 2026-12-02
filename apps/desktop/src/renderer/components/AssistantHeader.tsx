import { useT } from '@jini-ai/ui';
import { ConversationList, ConversationTitle, defaultConversationListHooks } from '@jini-ai/chat/react';
import type { useSessionChats } from '../hooks/use-session-chats.ts';
import type { ConversationBridge } from '../../contracts/bridge.ts';
import { ChatHistorySearch } from './ChatHistorySearch.tsx';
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
const historyId = 'difm-chat-history';

function ChatPageActions({ create, disabled, history }: { create: () => void; disabled: boolean; history: HistoryControls }) {
  const t = useT();
  return <div className="difm-chat-head-actions">
    <IconButton label={t('New chat')} icon="edit-box-line" onClick={create} disabled={disabled} />
    <IconButton label={t(history.open ? 'Hide conversations' : 'Show conversations')} icon="layout-right-line"
      aria-expanded={history.open} aria-controls={historyId} onClick={history.toggle} />
  </div>;
}

function DockChatActions({ dock, session, blocked, createDisabled }: {
  dock: DockControls; session: Session; blocked: boolean; createDisabled: boolean;
}) {
  const t = useT();
  const { active, chats, create, rename, select } = session;
  return <div className="difm-chat-head-actions">
    <ConversationList hooks={defaultConversationListHooks} triggerLabel={t('Chats')}
      conversations={chats.map((chat) => ({ ...chat, title: chat.title ?? t('New chat') }))}
      activeConversationId={active?.id ?? null} onSelect={(id) => { if (!blocked) select({ id }); }} onCreate={create}
      onRename={(id, title) => rename({ id, title })} createDisabled={createDisabled} />
    {active && session.trash && <IconButton label={t('Move chat to Trash')} icon="delete-bin-line"
      disabled={blocked} onClick={() => session.trash?.(active.id)} />}
    <IconButton label={t('Expand to Chat')} icon="expand-diagonal-line" onClick={dock.onExpand} />
    <IconButton label={t('Close assistant')} icon="close-line" onClick={dock.onClose} />
  </div>;
}

export function AssistantHeader({ session, busy, dock, history }: {
  session: Session; busy: boolean; dock?: DockControls; history?: HistoryControls;
}) {
  const t = useT();
  const { active, create, rename } = session;
  const blocked = busy || session.loading;
  const createDisabled = blocked || active?.messageCount === 0;
  return <header className="difm-chat-head">
    <div className="difm-chat-title">{active && <ConversationTitle title={active.title} displayTitle={active.title ?? t('New chat')}
      onRename={(title) => rename({ id: active.id, title })} />}</div>
    {history && <ChatPageActions history={history} create={create} disabled={createDisabled} />}
    {dock && <DockChatActions dock={dock} session={session} blocked={blocked} createDisabled={createDisabled} />}
  </header>;
}

export function ChatHistory({ session, busy, open, history }: { session: Session; busy: boolean; open: boolean; history?: ConversationBridge }) {
  const t = useT();
  const { active, chats, create, select, loading } = session;
  const blocked = busy || loading;
  return (
    <aside className="difm-chat-history" id={historyId} aria-label={t('Conversations')} hidden={!open}>
      <button type="button" className="difm-button" onClick={create} disabled={blocked || active?.messageCount === 0}>
        <Glyph name="add-line" /> {t('New chat')}
      </button>
      {history?.search && <ChatHistorySearch search={history.search} blocked={blocked} open={open} reopen={(id) => select({ id, refresh: true })} />}
      <ul className="difm-chat-history-list">
        {chats.map(({ id, title }) => (
          <li key={id}>
            <button type="button" title={title ?? t('New chat')} aria-current={active?.id === id ? 'true' : undefined}
              disabled={blocked} onClick={() => select({ id })}>{title ?? t('New chat')}</button>
            {session.trash && <IconButton label={t('Move {value1} to Trash', { value1: title ?? 'chat' })} icon="delete-bin-line"
              disabled={blocked} onClick={() => session.trash?.(id)} />}
          </li>
        ))}
      </ul>
    </aside>
  );
}
