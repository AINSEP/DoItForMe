import { ConversationList, ConversationTitle, defaultConversationListHooks } from '@jini-ai/chat/react';
import type { useSessionChats } from '../hooks/use-session-chats.ts';
import { Glyph, IconButton } from './ShellChrome.tsx';

export interface DockControls {
  expanded: boolean;
  onExpand: () => void;
  onClose: () => void;
}

const defaultTitle = 'DoItForMe assistant';

export function AssistantHeader({ session, busy, expanded, onExpand, onClose }: DockControls & {
  session: ReturnType<typeof useSessionChats>; busy: boolean;
}) {
  const { active, chats, create, rename, select } = session;
  return (
    <header className="difm-chat-head">
      <div className="difm-chat-title"><ConversationTitle title={active.title} displayTitle={active.title ?? defaultTitle}
        onRename={(title) => rename({ id: active.id, title })} /></div>
      <div className="difm-chat-head-actions">
        <ConversationList hooks={defaultConversationListHooks} triggerLabel="Chats" nativeTitle={false}
          conversations={chats.map(({ id, title, messages }) => ({ id, title: title ?? defaultTitle, messageCount: messages.length }))}
          activeConversationId={active.id} onSelect={(id) => { if (!busy) select(id); }} onCreate={create}
          onRename={(id, title) => rename({ id, title })} createDisabled={busy || active.messages.length === 0} />
        <a className="difm-icon-button" href="#/settings" aria-label="Assistant settings" title="Assistant settings">
          <Glyph name="settings-3-line" />
        </a>
        <IconButton label={expanded ? 'Restore assistant panel' : 'Expand assistant panel'}
          icon={expanded ? 'collapse-diagonal-line' : 'expand-diagonal-line'} onClick={onExpand} />
        <IconButton label="Close assistant" icon="close-line" onClick={onClose} />
      </div>
    </header>
  );
}
