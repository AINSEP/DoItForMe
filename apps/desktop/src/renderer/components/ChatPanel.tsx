import { useT } from '@jini-ai/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComposerDiscoverySelection } from '@jini-ai/chat/react';
import { ChatPane, type ChatPaneActivity, type ChatPaneRunContextInput } from '@jini-ai/chat/react/chat-pane';
import { fastApiId, fastApiLabel } from '../../contracts/fast-api.ts';
import { readBridge } from '../bridge.ts';
import { ChatSkillFeedback } from './ChatSkillFeedback.tsx';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { createChatTransport } from '../chat-transport.ts';
import type { useAgentInventory } from '../hooks/use-agent-inventory.ts';
import { useAttachmentAccess } from '../hooks/use-attachment-access.ts';
import { useAgentPicker } from '../hooks/use-agent-picker.ts';
import { useSessionChats } from '../hooks/use-session-chats.ts';
import { AssistantHeader, ChatHistory, type DockControls } from './AssistantHeader.tsx';
import { ChatQueueBoundary, ChatQueueFooter, useDesktopChatPane, type HeldMessage } from './ChatQueue.tsx';
import { DesktopChatSurfaces } from './ChatSurfaces.tsx';
import { currentViewId } from '../views/routes.ts';
import { LIBRARY_PANEL_ID } from '../pages/library/panels.ts';
import { usePageHash } from '../pages/notes/shared.ts';
import { readWorkspaceContext } from '../../contracts/workspace-context.ts';
import { assistantId, IconButton } from './ShellChrome.tsx';
import './chat-agent-picker.css';

const discovery = [
  { id: 'files', label: 'Files', items: [{ id: LIBRARY_PANEL_ID, label: 'Open Library' }] },
  { id: 'addons', label: 'Add-ons', items: [{ id: 'skills', label: 'Browse skills' }, { id: 'integrations', label: 'Browse integrations' }] },
];

type Inventory = ReturnType<typeof useAgentInventory>;
type Picker = ReturnType<typeof useAgentPicker>;
type Session = ReturnType<typeof useSessionChats>;
type History = { open: boolean; toggle: () => void };

function agentRunContext({ selection }: ChatPaneRunContextInput) {
  return { model: selection.model, reasoning: selection.reasoning, activeViewId: currentViewId(), workspace: readWorkspaceContext(location.hash) };
}

function ChatNotices({ notices }: { notices: (string | null)[] }) {
  return notices.filter(Boolean).map((notice) => <p key={notice} className="difm-chat-note" role="status">{notice}</p>);
}

function useAssistantEngines({ inventory, picker }: { inventory: Inventory; picker: Picker }) {
  const fast = inventory.agents.find(({ id }) => id === fastApiId);
  const fastOnly = fast && inventory.agents.length === 1 && picker.selection?.agentId !== fastApiId;
  const activateFast = fastOnly ? () => picker.changeSelection({ agentId: fast.id, model: fast.models[0]?.id }) : undefined;
  return { agents: fastOnly ? [] : inventory.agents, activateFast };
}

function SkillFeedbackFooter({ busy, session }: { busy: boolean; session: Session }) {
  const skills = readBridge({ win: window })?.skills;
  const conversationId = session.active?.id;
  if (busy || !skills || !conversationId) return null;
  return <ChatSkillFeedback bridge={skills} messages={session.messages} conversationId={conversationId} />;
}

function AssistantPane({ session, inventory, picker, transport, header, onActivityChange, busy, files }: {
  session: Session; inventory: Inventory; picker: Picker; transport: ReturnType<typeof createChatTransport>;
  files?: ChatBridge['files']; header: React.ReactNode; busy: boolean; onActivityChange: (activity: ChatPaneActivity) => void;
}) {
  const t = useT();
  const groups = discovery.map((group) => ({
    ...group, label: t(group.label), items: group.items.map((item) => ({ ...item, label: t(item.label) })),
  }));
  const conversationId = session.active?.id;
  const fileAccess = useAttachmentAccess({ bridge: files, conversationId });
  const { agents, activateFast } = useAssistantEngines({ inventory, picker });
  function selectContext({ item }: ComposerDiscoverySelection) {
    location.hash = `/${item.id}`;
  }

  return <ChatPane useChatPaneHook={useDesktopChatPane} transport={transport} conversationId={session.active?.id ?? null}
      initialMessages={session.messages} onMessagesChange={session.setMessages} onActivityChange={onActivityChange}
      agents={agents} scanningAgents={inventory.loading} onRescanAgents={inventory.rescan}
      selection={picker.selection} onSelectionChange={picker.changeSelection} runContext={agentRunContext}
      agentHandle="difm-assistant" workingDirectoryControlPlacement="none" disabled={session.loading}
      agentPluginsMode="off" toolCallDisplay="hidden" showUsageLine={false} header={header}
      placeholder={t('Ask the assistant to do something…')}
      emptyState={<h1 className="difm-chat-welcome">{t('What can I help you with?')}</h1>}
      {...fileAccess} composerSlots={{ discoveryGroups: groups, onDiscoverySelect: selectContext }}
      footer={<div className="difm-chat-notices">
        {activateFast && <button className="difm-button" type="button" disabled={busy} onClick={activateFast}>Use {fastApiLabel}</button>}
        <SkillFeedbackFooter busy={busy} session={session} />
        <ChatQueueFooter busy={busy} />
        <ChatNotices notices={[inventory.error, session.error, picker.saveError ? t('Could not save your agent selection.') : null]} />
      </div>}
    />;
}

function useLinkedChat({ session, busy }: { session: Session; busy: boolean }) {
  const hash = usePageHash();
  const id = new URLSearchParams(hash.split('?')[1]).get('conversation');
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!hash.startsWith('#/chat?') || !id) {
      handled.current = null;
      return;
    }
    if (busy || session.loading || handled.current === id) return;
    if (session.chats.some((chat) => chat.id === id)) {
      handled.current = id;
      session.select({ id });
    }
  }, [busy, hash, id, session]);
}

function AssistantChat({ bridge, inventory, dock, history }: { bridge: ChatBridge; inventory: Inventory; dock?: DockControls; history: History }) {
  const t = useT();
  const transport = useMemo(() => createChatTransport({ bridge }), [bridge]);
  const picker = useAgentPicker({ bridge, agents: inventory.agents, loading: inventory.loading });
  const session = useSessionChats({ history: bridge.history });
  const [held, setHeld] = useState<ReadonlyMap<string, readonly HeldMessage[]>>(() => new Map());
  const [activity, setActivity] = useState<ChatPaneActivity>('ready');
  const busy = activity === 'queued' || activity === 'streaming';
  useLinkedChat({ session, busy });
  const chatId = session.active?.id;
  const header = <AssistantHeader dock={dock} session={session} busy={busy} history={dock ? undefined : history} />;
  return <DesktopChatSurfaces transport={transport}>
    <div className="difm-chat-conversation">
      {picker.selection && chatId
        ? <ChatQueueBoundary key={chatId} messages={held.get(chatId) ?? []} update={(apply) => setHeld((current) => {
          const next = new Map(current);
          const messages = apply(current.get(chatId) ?? []);
          if (messages.length) next.set(chatId, messages);
          else next.delete(chatId);
          return next;
        })}>
          <AssistantPane session={session} inventory={inventory} picker={picker} busy={busy}
            transport={transport} header={header} onActivityChange={setActivity} files={bridge.files} />
        </ChatQueueBoundary>
        : <>{header}<div className="difm-chat-notices">
          <ChatNotices notices={[session.error, session.loading ? t('Loading chats…') : null,
            !picker.selection ? t('Loading agent selection…') : null]} />
        </div></>}
    </div>
    {!dock && <ChatHistory session={session} busy={busy} open={history.open} />}
  </DesktopChatSurfaces>;
}

export function ChatPanel({ bridge, inventory, hidden, dock, history }: {
  bridge: ChatBridge | undefined; inventory: Inventory; hidden: boolean; dock?: DockControls; history: History;
}) {
  const t = useT();
  return <section id={dock ? assistantId : undefined} tabIndex={dock ? -1 : undefined} className="difm-chat" aria-label={t(dock ? 'Assistant' : 'Chat')} hidden={hidden} data-view={dock ? 'dock' : 'page'}>
    {bridge ? <AssistantChat bridge={bridge} inventory={inventory} dock={dock} history={history} /> : <div className="difm-chat-conversation">
      {dock && <header className="difm-chat-head"><strong>{t('Assistant')}</strong>
        <IconButton label={t('Close assistant')} icon="close-line" onClick={dock.onClose} /></header>}
      <p className="difm-chat-note">{t('Open Do It For Me in Electron to chat.')}</p>
    </div>}
  </section>;
}
