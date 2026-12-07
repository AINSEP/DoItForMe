import type { MeetingReviewDraft } from '../../features/meeting/contracts/index.ts';
import { useMeetingReviewDraft, type MeetingComposer } from '../../features/meeting/renderer/index.ts';
import { currentAssistantContext, useAssistantObject } from '../assistant-context.ts';
import { useI18n, useT } from '@jini-ai/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNarrowWindow, DRAWER_BELOW } from '../hooks/use-narrow-window.ts';
import type { ComposerDiscoverySelection } from '@jini-ai/chat/react';
import { ChatPane, type ChatPaneActivity, type ChatPaneRunContextInput, type ChatPaneComposerHandle } from '@jini-ai/chat/react/chat-pane';
import { fastApiId, fastApiLabel } from '../../contracts/fast-api.ts';
import { isPickerEngine } from '../../contracts/chat-engines.ts';
import { readBridge } from '../bridge.ts';
import { ChatSkillMark } from './ChatSkillFeedback.tsx';
import type { AudioBridge, AudioSettings } from '../../contracts/audio.ts';
import { useChatAudio } from '../audio/ChatAudio.tsx';
import type { ReplyListener } from '../audio/use-spoken-reply.ts';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { redactChatCredentials } from '../../contracts/chat-credentials.ts';
import { createChatTransport } from '../chat-transport.ts';
import type { useAgentInventory } from '../hooks/use-agent-inventory.ts';
import { useAttachmentAccess } from '../hooks/use-attachment-access.ts';
import { useAgentPicker } from '../hooks/use-agent-picker.ts';
import { useSessionChats } from '../hooks/use-session-chats.ts';
import { focusMessage } from './ChatHistorySearch.tsx';
import { AssistantHeader, ChatHistory, type DockControls } from './AssistantHeader.tsx';
import { ChatQueueBoundary, ChatQueueFooter, ChatRetry, useDesktopChatPane, type HeldMessage } from './ChatQueue.tsx';
import { ChatReferencePicker } from './ChatReferencePicker.tsx';
import { ChatApprovalNotice } from './ChatApproval.tsx';
import { followExternalAnchor } from '../external-link.ts';
import { ChatProgressLine } from './ChatProgress.tsx';
import { DesktopChatSurfaces } from './ChatSurfaces.tsx';
import { LIBRARY_PANEL_ID } from '../pages/library/panels.ts';
import { usePageHash } from '../shared/page-hash.ts';
import { assistantId } from '../shared/ShellChrome.tsx';
import { IconButton } from '../shared/IconButton.tsx';
import { useAgentPluginExclusions } from './use-agent-plugin-exclusions.ts';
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
type AgentPluginsMode = 'auto' | 'ask' | 'off';

function agentRunContext({ selection }: ChatPaneRunContextInput) {
  return { model: selection.model, reasoning: selection.reasoning, ...currentAssistantContext() };
}

function ChatNotices({ notices }: { notices: (string | null)[] }) {
  const t = useT();
  return notices.filter((notice): notice is string => Boolean(notice)).map((notice) => <p key={notice} className="difm-chat-note" role="status">{t(notice)}</p>);
}

function useAssistantEngines({ inventory, picker }: { inventory: Inventory; picker: Picker }) {
  const fast = inventory.agents.find(({ id }) => id === fastApiId);
  const fastOnly = fast && inventory.agents.length === 1 && picker.selection?.agentId !== fastApiId;
  const activateFast = fastOnly ? () => picker.changeSelection({ agentId: fast.id, model: fast.models[0]?.id }) : undefined;
  return { agents: fastOnly ? [] : inventory.agents.filter(isPickerEngine), activateFast };
}

function ComposerAccessories({ busy, session, voice }: { busy: boolean; session: Session; voice: React.ReactNode }) {
  return <>{voice}<ChatSkillMark bridge={readBridge({ win: window })?.skills} messages={session.messages} conversationId={session.active?.id} busy={busy} /></>;
}

function translatedDiscovery(t: ReturnType<typeof useT>) {
  return discovery.map((group) => ({
    ...group, label: t(group.label), items: group.items.map((item) => ({ ...item, label: t(item.label) })),
  }));
}

function useChatDiscovery({ meeting, canChooseReferences }: { meeting?: MeetingComposer; canChooseReferences: boolean }) {
  const t = useT();
  const [referencesOpen, setReferencesOpen] = useState(false);
  const groups = translatedDiscovery(t);
  const onDiscoverySelect = ({ item }: ComposerDiscoverySelection) => {
    if (meeting?.select(item.id)) return;
    if (item.id === 'chat-references') {
      if (canChooseReferences) setReferencesOpen(true);
      return;
    }
    location.hash = `/${item.id}`;
  };
  return { discoveryGroups: meeting ? [...groups, meeting.group] : groups, onDiscoverySelect,
    referencesOpen, closeReferences: () => setReferencesOpen(false) };
}

function ChatTurnStatus({ transport, busy }: { transport: ReturnType<typeof createChatTransport>; busy: boolean }) {
  return <><ChatProgressLine progress={transport.progress} busy={busy} /><ChatRetry busy={busy} /></>;
}

/** Pages such as Design prepare a request and drop it in the composer for the owner to review and send. */
function useComposeRequests(composer: { current: ChatPaneComposerHandle | null }, review?: MeetingReviewDraft, conversationId?: string, ready = true) {
  const reviewError = useMeetingReviewDraft({ review, conversationId, ready, composer });
  useEffect(() => {
    const insert = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') composer.current?.insertText(event.detail);
    };
    window.addEventListener('difm:assistant-compose', insert);
    return () => window.removeEventListener('difm:assistant-compose', insert);
  }, [composer]);
  return reviewError;
}

function canChooseChatReferences(busy: boolean, loading: boolean) {
  return !busy && !loading;
}

function AssistantPane({ session, inventory, picker, transport, header, onActivityChange, busy, files, audio, audioSettings, hidden, listen, agentPluginsMode, meetingReview, meeting }: Audio & {
  session: Session; inventory: Inventory; picker: Picker; transport: ReturnType<typeof createChatTransport>; agentPluginsMode: AgentPluginsMode; meetingReview?: MeetingReviewDraft;
  meeting?: MeetingComposer;
  listen: ReplyListener; files?: ChatBridge['files']; header: React.ReactNode; busy: boolean; onActivityChange: (activity: ChatPaneActivity) => void;
}) {
  const t = useT();
  const conversationId = session.active?.id;
  const { discoveryGroups, onDiscoverySelect, referencesOpen, closeReferences } = useChatDiscovery({ meeting, canChooseReferences: canChooseChatReferences(busy, session.loading) });
  useEffect(() => {
    if (session.sample) session.clearSample();
  }, [session]);
  const fileAccess = useAttachmentAccess({ bridge: files, conversationId });
  const { agents, activateFast } = useAssistantEngines({ inventory, picker });
  const composer = useRef<ChatPaneComposerHandle | null>(null);
  const voice = useChatAudio({ bridge: audio, settings: audioSettings, active: !hidden && !session.loading,
    conversationId, listen, insert: (text) => composer.current?.insertText(text) });
  const reviewError = useComposeRequests(composer, meetingReview, conversationId, !busy);
  return <>
    <ChatPane useTHook={useT} useChatPaneHook={useDesktopChatPane} transport={transport} conversationId={conversationId ?? null}
      redactUserText={redactChatCredentials}
      initialDraft={session.sample?.prompt} initialMessages={session.messages} onMessagesChange={session.setMessages} onActivityChange={onActivityChange}
      agents={agents} scanningAgents={inventory.loading} onRescanAgents={inventory.rescan}
      selection={picker.selection} onSelectionChange={picker.changeSelection} runContext={agentRunContext}
      agentHandle="difm-assistant" workingDirectoryControlPlacement="none" disabled={session.loading || inventory.loading}
      agentPluginsMode={agentPluginsMode} toolCallDisplay="collapsed" showUsageLine={false} header={header}
      placeholder={t('Ask the assistant to do something…')}
      emptyState={<h1 className="difm-chat-welcome">{t('What can I help you with?')}</h1>}
      {...fileAccess} composerHandle={composer}
      composerSlots={{ discoveryGroups, onDiscoverySelect,
        footerLeadingAccessory: <>{meeting?.indicator}<ComposerAccessories busy={busy} session={session} voice={voice.controls} /></> }}
      footer={<div className="difm-chat-notices">
        {activateFast && <button className="difm-button" type="button" disabled={busy} onClick={activateFast}>{t('Use')} {fastApiLabel}</button>}
        {voice.status}
        {meeting?.message}
        <ChatTurnStatus transport={transport} busy={busy} />
        <ChatQueueFooter busy={busy} />
        <ChatNotices notices={[reviewError, inventory.error, session.error, picker.saveError ? t('Could not save your agent selection.') : null]} />
      </div>}
    />
    <ChatReferencesDialog open={referencesOpen} files={files} conversationId={conversationId} close={closeReferences} />
    </>;
}

function ChatReferencesDialog({ open, files, conversationId, close }: {
  open: boolean; files?: ChatBridge['files']; conversationId?: string; close: () => void;
}) {
  if (!open || !files || !conversationId) return null;
  return <ChatReferencePicker bridge={files} conversationId={conversationId} close={close} />;
}

function useLinkedChat({ session, busy, dock, transcript, ready }: {
  session: Session; busy: boolean; dock?: DockControls; transcript: React.RefObject<HTMLDivElement | null>; ready: boolean;
}) {
  const hash = usePageHash();
  const params = new URLSearchParams(hash.split('?')[1]);
  const id = !dock && hash.startsWith('#/chat?') ? params.get('conversation') : null;
  const message = params.get('message');
  const approval = params.get('approval');
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!id) {
      handled.current = null;
      return;
    }
    if ((busy && !approval) || session.loading || handled.current === hash) return;
    handled.current = hash;
    if (!approval || session.active?.id !== id) session.select({ id, refresh: Boolean(message) });
  }, [approval, busy, hash, id, message, session]);

  useEffect(() => {
    if (approval || dock || !message || session.active?.id !== id || session.loading || !ready) return;
    if (!hash.startsWith('#/chat?')) return;
    const frame = requestAnimationFrame(() => {
      focusMessage({ root: transcript.current, message });
    });
    return () => cancelAnimationFrame(frame);
  }, [approval, dock, hash, id, message, ready, session.active?.id, session.loading, session.messages, transcript]);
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

/**
 * Below the drawer width the past-chats panel is an overlay drawer. Its open state is local and starts
 * closed; the saved `chatHistoryOpen` is never changed by narrowing. A change to the saved value
 * (the toggle's wide-window path, or the assistant's commands) opens or closes the drawer too.
 */
function useHistoryView(history: History): History & { overlay: boolean } {
  const narrow = useNarrowWindow({ below: DRAWER_BELOW });
  const [drawer, setDrawer] = useState(false);
  const saved = useRef(history.open);
  useEffect(() => {
    if (saved.current === history.open) return;
    saved.current = history.open;
    setDrawer(history.open);
  }, [history.open]);
  useEffect(() => { if (!narrow) setDrawer(false); }, [narrow]);
  return narrow ? { open: drawer, toggle: () => setDrawer((open) => !open), overlay: true } : { ...history, overlay: false };
}

function chatHeader({ dock, history, ...rest }: { dock?: DockControls; session: Session; busy: boolean; history: History; search?: NonNullable<ChatBridge['history']>['search'] }) {
  return <AssistantHeader {...rest} dock={dock} history={dock ? undefined : history} />;
}

function visibleConversation(hidden: boolean, chatId?: string) {
  return hidden ? undefined : chatId;
}

function waitingForChat({ header, meeting, session, selection, t }: {
  header: React.ReactNode; meeting?: MeetingComposer; session: Session; selection: Picker['selection']; t: ReturnType<typeof useT>;
}) {
  return <>{header}<div className="difm-chat-notices">
    {meeting?.indicator}{meeting?.message}
    <ChatNotices notices={[session.error, session.loading ? t('Loading chats…') : null,
      !selection ? t('Loading agent selection…') : null]} />
  </div></>;
}

function AssistantChat({ bridge, inventory, dock, history, sample, agentPluginsMode, meetingReview, meeting, approvalSlot, ...audio }: Audio & {
  bridge: ChatBridge; inventory: Inventory; dock?: DockControls; history: History; sample?: Sample; agentPluginsMode: AgentPluginsMode; meetingReview?: MeetingReviewDraft;
  meeting?: MeetingComposer; approvalSlot: HTMLElement | null;
}) {
  const { t, locale } = useI18n();
  const copy = useRef({ t, locale });
  copy.current = { t, locale };
  const listen = useRef<ReplyListener['current']>(null);
  const picker = useAgentPicker({ bridge, agents: inventory.agents, loading: inventory.loading });
  const session = useSessionChats({ history: bridge.history, redact: bridge.redact });
  const view = useHistoryView(history);
  const [held, setHeld] = useState<ReadonlyMap<string, readonly HeldMessage[]>>(() => new Map());
  const [activity, setActivity] = useState<ChatPaneActivity>('ready');
  const busy = activity === 'queued' || activity === 'streaming';
  const transcript = useRef<HTMLDivElement>(null);
  useLinkedChat({ session, busy, dock, transcript, ready: Boolean(picker.selection) });
  useSampleChat({ sample, session, busy });
  useAgentPluginExclusions({ bridge, messages: session.messages });
  const chatId = session.active?.id;
  const transport = useMemo(() => createChatTransport({ bridge, threadId: chatId ?? '', copy: () => copy.current, onReply: (reply) => listen.current?.(reply) }), [bridge, chatId]);
  const header = chatHeader({ dock, session, busy, history: view, search: bridge.history?.search });
  return <DesktopChatSurfaces transport={transport} approvals={bridge.approvals} conversationId={chatId}>
    <ChatApprovalNotice approvals={bridge.approvals} visibleConversation={visibleConversation(audio.hidden, chatId)} slot={approvalSlot} />
    <div className="difm-chat-conversation" ref={transcript}>
      {picker.selection && chatId
        ? <ChatQueueBoundary key={chatId + '/' + session.transcriptRevision} redact={bridge.redact} messages={held.get(chatId) ?? []} update={(apply) => setHeld((current) => {
          const next = new Map(current);
          const messages = apply(current.get(chatId) ?? []);
          if (messages.length) next.set(chatId, messages);
          else next.delete(chatId);
          return next;
        })}>
          <AssistantPane session={session} inventory={inventory} picker={picker} busy={busy}
            transport={transport} header={header} onActivityChange={setActivity} files={bridge.files} listen={listen} {...audio}
            agentPluginsMode={agentPluginsMode} meetingReview={meetingReview} meeting={meeting} />
        </ChatQueueBoundary>
        : waitingForChat({ header, meeting, session, selection: picker.selection, t })}
    </div>
    {!dock && <ChatHistory session={session} busy={busy} open={view.open} overlay={view.overlay} history={bridge.history} close={view.toggle} />}
  </DesktopChatSurfaces>;
}

export function ChatPanel({ bridge, inventory, hidden, dock, history, audio, audioSettings, sample, meetingReview, meeting, approvalSlot, drawerHeader, agentPluginsMode = 'auto' }: Audio & {
  bridge: ChatBridge | undefined; inventory: Inventory; dock?: DockControls; history: History; sample?: Sample; agentPluginsMode?: AgentPluginsMode; meetingReview?: MeetingReviewDraft;
  meeting?: MeetingComposer; approvalSlot: HTMLElement | null; drawerHeader?: React.ReactNode;
}) {
  const t = useT();
  return <section id={assistantId} tabIndex={dock ? -1 : undefined} className="difm-chat" onClick={(event) => followExternalAnchor(event, true)}
    onAuxClick={(event) => followExternalAnchor(event, true)} aria-label={t(dock ? 'Assistant' : 'Chat')} hidden={hidden} data-view={dock ? 'dock' : 'page'}>
    {drawerHeader}
    {dock && <AssistantContextBadge />}
    {bridge ? <AssistantChat bridge={bridge} inventory={inventory} dock={dock} history={history} sample={sample} hidden={hidden} audio={audio} audioSettings={audioSettings}
      agentPluginsMode={agentPluginsMode} meetingReview={meetingReview} meeting={meeting} approvalSlot={approvalSlot} /> : <div className="difm-chat-conversation">
      {dock && <header className="difm-chat-head"><strong>{t('Assistant')}</strong>
        <IconButton label={t('Close assistant')} icon="close-line" onClick={dock.onClose} /></header>}
      <p className="difm-chat-note">{t('Open Do It For Me in Electron to chat.')}</p>
    </div>}
  </section>;
}

function AssistantContextBadge() {
  const object = useAssistantObject();
  const t = useT();
  if (!object) return null;
  const detail = object.kind === 'sheet' ? [object.sheet, object.range].filter(Boolean).join(' · ')
    : object.kind === 'doc' ? object.text : object.kind === 'pdf' ? t('Page {page}', { page: object.page }) : undefined;
  return <div className="difm-assistant-context" aria-label={t('Current context')} title={detail}>
    <span>{t('Current context')}</span><strong>{object.title}</strong>{detail && <small>{detail}</small>}
  </div>;
}
