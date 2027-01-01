import type { ReactNode } from 'react';
import { useT } from '@jini-ai/ui';
import { ConversationTitle } from '@jini-ai/chat/react';
import type { useSessionChats } from '../hooks/use-session-chats.ts';
import type { ConversationBridge } from '../../contracts/bridge.ts';
import { DockPastChats } from './DockPastChats.tsx';
import { PastChats } from './PastChats.tsx';
import { IconButton } from '../shared/IconButton.tsx';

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

function ChatPageActions({ create, disabled, history, settings, useTHook = useT }: {
  create: () => void; disabled: boolean; history: HistoryControls; settings?: ReactNode; useTHook?: typeof useT;
}) {
  const t = useTHook();
  return <div className="difm-chat-head-actions">
    {settings}
    {!history.open && <IconButton label={t('New chat')} icon="chat-new-line" onClick={create} disabled={disabled} />}
    <IconButton label={t(history.open ? 'Hide conversations' : 'Show conversations')} icon="layout-right-line"
      aria-expanded={history.open} aria-controls={historyId} onClick={history.toggle} />
  </div>;
}

function DockChatActions({ dock, session, busy, createDisabled, search, settings, useTHook = useT }: {
  dock: DockControls; session: Session; busy: boolean; createDisabled: boolean; search?: ConversationBridge['search']; settings?: ReactNode; useTHook?: typeof useT;
}) {
  const t = useTHook();
  return <div className="difm-chat-head-actions">
    {settings}
    <IconButton label={t('New chat')} icon="chat-new-line" onClick={session.create} disabled={createDisabled} />
    <DockPastChats session={session} busy={busy} search={search} />
    <IconButton label={t('Expand to Chat')} icon="expand-diagonal-line" onClick={dock.onExpand} />
    <IconButton className="difm-icon-button difm-chat-close" label={t('Close assistant')} icon="close-line" onClick={dock.onClose} />
  </div>;
}

export function AssistantHeader({ session, busy, dock, history, search, settings, useTHook = useT }: {
  session: Session; busy: boolean; dock?: DockControls; history?: HistoryControls; search?: ConversationBridge['search']; settings?: ReactNode; useTHook?: typeof useT;
}) {
  const t = useTHook();
  const { active, create, rename } = session;
  // Replies belong to their own chat. Only a pending selection prevents navigation.
  const createDisabled = session.loading || (!busy && active?.messageCount === 0);
  return <header className="difm-chat-head">
    <div className="difm-chat-title">{active && <ConversationTitle key={active.id} title={active.title} displayTitle={active.title ?? t('New chat')}
      onRename={(title) => rename({ id: active.id, title })} />}</div>
    {history && <ChatPageActions history={history} settings={settings} create={create} disabled={createDisabled} useTHook={useTHook} />}
    {dock && <DockChatActions dock={dock} session={session} busy={busy} createDisabled={createDisabled} search={search} settings={settings} useTHook={useTHook} />}
  </header>;
}

export function ChatHistory({ session, busy, open, overlay, history, close, useTHook = useT }: {
  session: Session; busy: boolean; open: boolean; overlay: boolean; history?: ConversationBridge; close: () => void; useTHook?: typeof useT;
}) {
  const t = useTHook();
  return <>
    {open && overlay && <button type="button" className="difm-chat-history-backdrop" tabIndex={-1} aria-label={t('Hide conversations')} onClick={close} />}
    <aside className="difm-chat-history" id={historyId} aria-label={t('Conversations')} hidden={!open}
      onKeyDown={(event) => { if (overlay && event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); close(); } }}>
      {open && <PastChats session={session} busy={busy} search={history?.search} onClose={overlay ? close : undefined} />}
    </aside>
  </>;
}
