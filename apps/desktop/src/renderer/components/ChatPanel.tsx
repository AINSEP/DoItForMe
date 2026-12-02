import { useT } from '@jini-ai/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComposerDiscoverySelection } from '@jini-ai/chat/react';
import { ChatPane, type ChatPaneActivity, type ChatPaneRunContextInput, type ChatPaneComposerHandle } from '@jini-ai/chat/react/chat-pane';
import type { AudioBridge, AudioSettings } from '../../contracts/audio.ts';
import { useChatAudio } from '../audio/ChatAudio.tsx';
import type { ReplyListener } from '../audio/use-spoken-reply.ts';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { createChatTransport } from '../chat-transport.ts';
import type { useAgentInventory } from '../hooks/use-agent-inventory.ts';
import { useAttachmentAccess } from '../hooks/use-attachment-access.ts';
import { useAgentPicker } from '../hooks/use-agent-picker.ts';
import { useSessionChats } from '../hooks/use-session-chats.ts';
import { AssistantHeader, ChatHistory, type DockControls } from './AssistantHeader.tsx';
import { ChatQueueBoundary, ChatQueueFooter, useDesktopChatPane, type HeldMessage } from './ChatQueue.tsx';
import { ChatReferencePicker } from './ChatReferencePicker.tsx';
import { ChatApproval } from './ChatApproval.tsx';
import { DesktopChatSurfaces } from './ChatSurfaces.tsx';
import { currentViewId } from '../views/routes.ts';
import { LIBRARY_PANEL_ID } from '../pages/library/panels.ts';
import { usePageHash } from '../pages/notes/shared.ts';
import { readWorkspaceContext } from '../../contracts/workspace-context.ts';
import { assistantId, IconButton } from './ShellChrome.tsx';
import './chat-agent-picker.css';

const discovery = [
  { id: 'files', label: 'Files', items: [{ id: 'chat-references', label: 'Choose chat references' }, { id: LIBRARY_PANEL_ID, label: 'Open Library' }] },
  { id: 'addons', label: 'Add-ons', items: [{ id: 'skills', label: 'Browse skills' }, { id: 'integrations', label: 'Browse integrations' }] },
];

type Inventory = ReturnType<typeof useAgentInventory>;
type Picker = ReturnType<typeof useAgentPicker>;
type Session = ReturnType<typeof useSessionChats>;
type History = { open: boolean; toggle: () => void };
type Audio = { audio?: AudioBridge; audioSettings?: AudioSettings; hidden: boolean };

function agentRunContext({ selection }: ChatPaneRunContextInput) {
  return { model: selection.model, reasoning: selection.reasoning, activeViewId: currentViewId(), workspace: readWorkspaceContext(location.hash) };
}

function ChatNotices({ notices }: { notices: (string | null)[] }) {
  return notices.filter(Boolean).map((notice) => <p key={notice} className="difm-chat-note" role="status">{notice}</p>);
}

function AssistantPane({ session, inventory, picker, transport, header, onActivityChange, busy, files, audio, audioSettings, hidden, listen }: Audio & {
  session: Session; inventory: Inventory; picker: Picker; transport: ReturnType<typeof createChatTransport>;
  listen: ReplyListener; files?: ChatBridge['files']; header: React.ReactNode; busy: boolean; onActivityChange: (activity: ChatPaneActivity) => void;
}) {
  const t = useT();
  const [referencesOpen, setReferencesOpen] = useState(false);
  const conversationId = session.active?.id;
  const groups = discovery.map((group) => ({
    ...group, label: t(group.label), items: group.items.map((item) => ({ ...item, label: t(item.label) })),
  }));
  useEffect(() => {
    if (session.sample) session.clearSample();
  }, [session]);
  const fileAccess = useAttachmentAccess({ bridge: files, conversationId });
  const composer = useRef<ChatPaneComposerHandle | null>(null);
  const voice = useChatAudio({ bridge: audio, settings: audioSettings, active: !hidden && !session.loading,
    conversationId, listen, insert: (text) => composer.current?.insertText(text) });
  function selectContext({ item }: ComposerDiscoverySelection) {
    if (item.id === 'chat-references') {
      if (!busy && !session.loading) setReferencesOpen(true);
      return;
    }
    location.hash = `/${item.id}`;
  }

  return <>
    <ChatApproval approval={transport.approval} />
    <ChatPane useChatPaneHook={useDesktopChatPane} transport={transport} conversationId={conversationId ?? null}
      initialDraft={session.sample?.prompt} initialMessages={session.messages} onMessagesChange={session.setMessages} onActivityChange={onActivityChange}
      agents={inventory.agents} scanningAgents={inventory.loading} onRescanAgents={inventory.rescan}
      selection={picker.selection} onSelectionChange={picker.changeSelection} runContext={agentRunContext}
      agentHandle="difm-assistant" workingDirectoryControlPlacement="none" disabled={session.loading || inventory.loading}
      agentPluginsMode="off" toolCallDisplay="hidden" showUsageLine={false} header={header}
      placeholder={t('Ask the assistant to do something…')}
      emptyState={<h1 className="difm-chat-welcome">{t('What can I help you with?')}</h1>}
      {...fileAccess} composerHandle={composer} leadingAccessory={voice.controls} composerSlots={{ discoveryGroups: groups, onDiscoverySelect: selectContext }}
      footer={<div className="difm-chat-notices">
        {voice.status}
        <ChatQueueFooter busy={busy} />
        <ChatNotices notices={[inventory.error, session.error, picker.saveError ? t('Could not save your agent selection.') : null]} />
      </div>}
    />
    {referencesOpen && renderReferencePicker({ files, conversationId, close: () => setReferencesOpen(false) })}
    </>;
}

function renderReferencePicker({ files, conversationId, close }: {
  files?: ChatBridge['files']; conversationId?: string; close: () => void;
}) {
  return files && conversationId ? <ChatReferencePicker bridge={files} conversationId={conversationId} close={close} /> : null;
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

type Sample = { prompt: string };

function useSampleChat({ sample, session, busy }: { sample?: Sample; session: Session; busy: boolean }) {
  const handled = useRef<Sample | undefined>(undefined);
  useEffect(() => {
    if (!sample || handled.current === sample || busy || session.loading) return;
    handled.current = sample;
    session.createSample(sample.prompt);
  }, [sample, busy, session]);
}

function AssistantChat({ bridge, inventory, dock, history, sample, ...audio }: Audio & { bridge: ChatBridge; inventory: Inventory; dock?: DockControls; history: History; sample?: Sample }) {
  const t = useT();
  const listen = useRef<ReplyListener['current']>(null);
  const picker = useAgentPicker({ bridge });
  const session = useSessionChats({ history: bridge.history });
  const [held, setHeld] = useState<ReadonlyMap<string, readonly HeldMessage[]>>(() => new Map());
  const [activity, setActivity] = useState<ChatPaneActivity>('ready');
  const busy = activity === 'queued' || activity === 'streaming';
  useLinkedChat({ session, busy });
  useSampleChat({ sample, session, busy });
  const chatId = session.active?.id;
  const transport = useMemo(() => createChatTransport({ bridge, threadId: chatId ?? '', onReply: (reply) => listen.current?.(reply) }), [bridge, chatId]);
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
            transport={transport} header={header} onActivityChange={setActivity} files={bridge.files} listen={listen} {...audio} />
        </ChatQueueBoundary>
        : <>{header}<div className="difm-chat-notices">
          <ChatNotices notices={[session.error, session.loading ? t('Loading chats…') : null,
            !picker.selection ? t('Loading agent selection…') : null]} />
        </div></>}
    </div>
    {!dock && <ChatHistory session={session} busy={busy} open={history.open} />}
  </DesktopChatSurfaces>;
}

export function ChatPanel({ bridge, inventory, hidden, dock, history, audio, audioSettings, sample }: Audio & {
  bridge: ChatBridge | undefined; inventory: Inventory; dock?: DockControls; history: History; sample?: Sample;
}) {
  const t = useT();
  return <section id={dock ? assistantId : undefined} tabIndex={dock ? -1 : undefined} className="difm-chat" aria-label={t(dock ? 'Assistant' : 'Chat')} hidden={hidden} data-view={dock ? 'dock' : 'page'}>
    {bridge ? <AssistantChat bridge={bridge} inventory={inventory} dock={dock} history={history} sample={sample} hidden={hidden} audio={audio} audioSettings={audioSettings} /> : <div className="difm-chat-conversation">
      {dock && <header className="difm-chat-head"><strong>{t('Assistant')}</strong>
        <IconButton label={t('Close assistant')} icon="close-line" onClick={dock.onClose} /></header>}
      <p className="difm-chat-note">{t('Open Do It For Me in Electron to chat.')}</p>
    </div>}
  </section>;
}
