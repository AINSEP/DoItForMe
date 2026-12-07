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

function ChatPageActions({ create, disabled, history }: { create: () => void; disabled: boolean; history: HistoryControls }) {
  const t = useT();
  return <div className="difm-chat-head-actions">
    {!history.open && <IconButton label={t('New chat')} icon="edit-box-line" onClick={create} disabled={disabled} />}
    <IconButton label={t(history.open ? 'Hide conversations' : 'Show conversations')} icon="layout-right-line"
      aria-expanded={history.open} aria-controls={historyId} onClick={history.toggle} />
  </div>;
}

function DockChatActions({ dock, session, busy, createDisabled, search }: {
  dock: DockControls; session: Session; busy: boolean; createDisabled: boolean; search?: ConversationBridge['search'];
}) {
  const t = useT();
  return <div className="difm-chat-head-actions">
    <IconButton label={t('New chat')} icon="edit-box-line" onClick={session.create} disabled={createDisabled} />
    <DockPastChats session={session} busy={busy} search={search} />
    <IconButton label={t('Expand to Chat')} icon="expand-diagonal-line" onClick={dock.onExpand} />
    <IconButton label={t('Close assistant')} icon="close-line" onClick={dock.onClose} />
  </div>;
}

export function AssistantHeader({ session, busy, dock, history, search }: {
  session: Session; busy: boolean; dock?: DockControls; history?: HistoryControls; search?: ConversationBridge['search'];
}) {
  const t = useT();
  const { active, create, rename } = session;
  const blocked = busy || session.loading;
  const createDisabled = blocked || active?.messageCount === 0;
  return <header className="difm-chat-head">
    <div className="difm-chat-title">{active && <ConversationTitle key={active.id} title={active.title} displayTitle={active.title ?? t('New chat')}
      onRename={(title) => rename({ id: active.id, title })} />}</div>
    {history && <ChatPageActions history={history} create={create} disabled={createDisabled} />}
    {dock && <DockChatActions dock={dock} session={session} busy={busy} createDisabled={createDisabled} search={search} />}
  </header>;
}

export function ChatHistory({ session, busy, open, overlay, history, close }: {
  session: Session; busy: boolean; open: boolean; overlay: boolean; history?: ConversationBridge; close: () => void;
}) {
  const t = useT();
  return <>
    {open && overlay && <button type="button" className="difm-chat-history-backdrop" tabIndex={-1} aria-label={t('Hide conversations')} onClick={close} />}
    <aside className="difm-chat-history" id={historyId} aria-label={t('Conversations')} hidden={!open}
      onKeyDown={(event) => { if (overlay && event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); close(); } }}>
      {open && <IconButton className="difm-icon-button difm-chat-history-close" label={t('Hide conversations')} icon="close-line" onClick={close} />}
      {open && <PastChats session={session} busy={busy} search={history?.search} />}
    </aside>
  </>;
}
