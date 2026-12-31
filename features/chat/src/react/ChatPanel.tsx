import { useComposerVoiceInput } from '@jini-ai/voice/react';
import { useShownChat } from './chat-on-screen.js';
import { typedAnswerDelivery } from './ChatSurfaces.js';
import type { useI18n, useT } from '@jini-ai/ui';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatStopOnExitPort, ComposerDiscoveryGroup, ComposerDiscoverySelection } from '@jini-ai/chat/react';
import type { ChatMessage } from '@jini-ai/chat';
import { ChatPane, type ChatPaneActivity, type ChatPaneRunContextInput, type ChatPaneComposerHandle } from '@jini-ai/chat/react/chat-pane';
import { chatPaneAgent, localSelection } from './pane-selection.js';
import { isPickerEngine } from '@difm/contracts';
import type { AudioBridge, AudioSettings } from '@difm/contracts/audio';
import type { ReplyListener } from './audio/use-spoken-reply.js';
import type { ChatFilesBridge, ApprovalAnswer, ChoiceAnswer, ChatApprovalNoticePort, ConversationBridge } from '@difm/contracts';
import type { ComponentType, MouseEvent, ReactNode } from 'react';
import { redactChatCredentials } from '@difm/contracts';
import type { createChatTransport } from './chat-transport.js';
import type { useAgentInventory } from './use-agent-inventory.js';
import type { useAgentPicker } from './use-agent-picker.js';
import { sampleStep, type useSessionChats } from './use-session-chats.js';
import { focusMessage } from './ChatHistorySearch.js';
import type { HistoryUi } from './PastChats.js';
import type { RedactDraft } from './chat-actions.js';
import { useDesktopChatPane, useStopRequests, type HeldMessage } from './ChatQueue.js';
import type { ChatApprovalNotice } from './ChatApproval.js';
import { DraftProvenanceContext, insertionHandlers, useSurfaceProvenance } from './draft-provenance.js';
import type { ChatProgressLine } from './ChatProgress.js';
import { LIBRARY_PANEL_ID } from '@difm/contracts';
import { ChatSteps, ChatStepsStatus } from './ChatSteps.js';
import { ChatBehaviorSettings, type ChatCliAccessPort, type ChatDisplay } from './ChatBehaviorSettings.js';
import { useReplyMark } from './ChatSkillFeedback.js';
import './chat-agent-picker.css';

const discovery = [
  { id: 'files', label: 'Files', items: [{ id: 'chat-references', label: 'Choose chat references' }, { id: LIBRARY_PANEL_ID, label: 'Open Library' }] },
  { id: 'addons', label: 'Add-ons', items: [{ id: 'skills', label: 'Browse skills' }, { id: 'connectors', label: 'Browse connectors' }] },
];

type Inventory = ReturnType<typeof useAgentInventory>;
type Picker = ReturnType<typeof useAgentPicker>;
type Session = ReturnType<typeof useSessionChats>;
type History = { open: boolean; toggle: () => void };
type Audio = { audio?: AudioBridge; audioSettings?: AudioSettings; hidden: boolean };
type AgentPluginsMode = 'auto' | 'ask' | 'off';

type DockControls = { onExpand: () => void; onClose: () => void };
type MeetingComposer = { group: ComposerDiscoveryGroup; select: (id: string) => boolean; indicator?: ReactNode; message?: ReactNode };
type Transport = ReturnType<typeof createChatTransport>;
type ChatBridge = {
  approvals?: ChatApprovalNoticePort & { recordDecision: (input: ApprovalAnswer) => Promise<unknown> };
  redact?: RedactDraft;
  history?: ConversationBridge;
  files?: ChatFilesBridge;
};
type Context = ReturnType<Extract<React.ComponentProps<typeof ChatPane>['runContext'], (input: ChatPaneRunContextInput) => unknown>>;
type HeaderProps = { dock?: DockControls; session: Session; busy: boolean; history?: History; search?: ConversationBridge['search']; settings?: ReactNode };
type PanelRoom = { useT: typeof useT; useI18n: typeof useI18n; IconButton: HistoryUi['IconButton']; assistantId: string };
export type ChatPanelUi<B extends ChatBridge, R> = PanelRoom & {
  readContext: () => Context;
  followAnchor: (event: MouseEvent, allowHash?: boolean) => void;
  openPage: (id: string) => void;
  usePageHash: () => string;
  useNarrow: () => boolean;
  useAgentPicker: (input: { bridge: B; agents: Inventory['agents']; loading: boolean }) => Picker;
  useSessionChats: (input: { history?: ConversationBridge; redact?: RedactDraft }) => Session;
  useSkillGroupDiscovery?: () => ComposerDiscoveryGroup | undefined;
  useAgentPluginExclusions: (input: { bridge: B; messages: Session['messages'] }) => void;
  useAttachmentAccess: (input: { bridge?: ChatFilesBridge; conversationId?: string }) => ReturnType<typeof import('./use-attachment-access.js').useAttachmentAccess>;
  useChatAudio: (input: Omit<Parameters<typeof import('./audio/ChatAudio.js').useChatAudio>[0], 'ui' | 'voicePorts'>) => ReturnType<typeof import('./audio/ChatAudio.js').useChatAudio>;
  forkChat?: (input: { conversationId: string; messageId: string }) => Promise<{ id: string }>;
  answerChoice?: (input: ChoiceAnswer) => Promise<{ delivered: boolean }>;
  useMeetingReview: (input: { review?: R; conversationId?: string; ready: boolean; composer: React.RefObject<ChatPaneComposerHandle | null> }) => string | null;
  createTransport: (input: Omit<Parameters<typeof createChatTransport>[0], 'bridge' | 'answer'> & { bridge: B }) => Transport;
  ChatAddFolder: ComponentType<{ onPick: (path: string) => void; disabled?: boolean }>;
  ChatReferencePicker: ComponentType<{ bridge: ChatFilesBridge; conversationId: string; close: () => void }>;
  ChatMemoryReceipt?: ComponentType<{ messages: Session['messages'] }>;
  ChatSkillMark: ComponentType<{ messages: readonly ChatMessage[]; conversationId?: string; busy: boolean }>;
  AssistantHeader: ComponentType<HeaderProps>;
  ChatHistory: ComponentType<{ session: Session; busy: boolean; open: boolean; overlay: boolean; history?: ConversationBridge; close: () => void }>;
  ChatProgressLine: ComponentType<Omit<Parameters<typeof ChatProgressLine>[0], 'useTranslate'>>;
  ChatApprovalNotice: ComponentType<Omit<Parameters<typeof ChatApprovalNotice>[0], 'useTranslate' | 'Glyph'>>;
  ChatQueueBoundary: ComponentType<Omit<Parameters<typeof import('./ChatQueue.js').ChatQueueBoundary>[0], 'readContext'>>;
  ChatQueueFooter: ComponentType<{ busy: boolean }>;
  ChatRetry: ComponentType<{ busy: boolean; failure?: Transport['failure'] }>;
  DesktopChatSurfaces: ComponentType<{ transport: Transport; children: ReactNode; approvals?: ChatBridge['approvals']; conversationId?: string }>;
};

function agentRunContext({ selection, origin }: ChatPaneRunContextInput, read: () => Context) {
  return { model: selection.model, reasoning: selection.reasoning, ...read(), origin };
}

export function ChatNotices({ notices, retry, ui }: { notices: (string | null)[]; retry?: () => void; ui: Pick<PanelRoom, 'useT'> }) {
  const t = ui.useT();
  return <>
    {notices.filter((notice): notice is string => Boolean(notice)).map((notice) => <p key={notice} className="difm-chat-note" role="status">{t(notice)}</p>)}
    {retry && <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>}
  </>;
}

function translatedDiscovery(t: ReturnType<typeof useT>) {
  return discovery.map((group) => ({
    ...group, label: t(group.label), items: group.items.map((item) => ({ ...item, label: t(item.label) })),
  }));
}

function useChatDiscovery({ meeting, skillGroups, canChooseReferences, useT, openPage }: { meeting?: MeetingComposer; skillGroups?: ComposerDiscoveryGroup; canChooseReferences: boolean; useT: PanelRoom['useT']; openPage: (id: string) => void }) {
  const t = useT();
  const provenance = useContext(DraftProvenanceContext);
  const [referencesOpen, setReferencesOpen] = useState(false);
  const groups = translatedDiscovery(t);
  const onDiscoverySelect = ({ item, source }: ComposerDiscoverySelection) => {
    if (item.kind === 'skill-group') return provenance?.keepPickedGroup({ item, source });
    if (meeting?.select(item.id)) return;
    if (item.id === 'chat-references') {
      if (canChooseReferences) setReferencesOpen(true);
      return;
    }
    openPage(item.id);
  };
  return { discoveryGroups: [...groups, ...[meeting?.group, skillGroups].filter((group) => group !== undefined)], onDiscoverySelect,
    referencesOpen, closeReferences: () => setReferencesOpen(false) };
}

function ChatTurnStatus<B extends ChatBridge, R>({ transport, busy, messages, ui }: { transport: Transport; busy: boolean; messages: Session['messages']; ui: ChatPanelUi<B, R> }) {
  return <><ui.ChatProgressLine progress={transport.progress} busy={busy} /><ui.ChatRetry busy={busy} failure={transport.failure} /><ChatStepsStatus messages={messages} useT={ui.useT} /></>;
}

/** Pages such as Design prepare a request and drop it in the composer for the owner to review and send. */
function useComposeRequests(composer: { current: ChatPaneComposerHandle | null }) {
  useEffect(() => {
    const insert = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') composer.current?.insertText(event.detail);
    };
    window.addEventListener('difm:assistant-compose', insert);
    return () => window.removeEventListener('difm:assistant-compose', insert);
  }, [composer]);
}

function useSkillGroups(ui: { useSkillGroupDiscovery?: () => ComposerDiscoveryGroup | undefined }) {
  const useDiscovery = ui.useSkillGroupDiscovery ?? (() => undefined);
  return useDiscovery();
}

function canChooseChatReferences(busy: boolean, loading: boolean) {
  return !busy && !loading;
}

function paneDisplay(display?: ChatDisplay) {
  return {
    toolCallDisplay: display?.chatToolCalls ?? 'collapsed',
    showUsageLine: display?.chatDoneLine !== false,
    showThinking: display?.chatThinking !== false,
  };
}

function useSplitReply({ ui, session }: { ui: Pick<ChatPanelUi<ChatBridge, unknown>, 'forkChat' | 'useT'>; session: Session }) {
  const t = ui.useT();
  const [error, setError] = useState<string | null>(null);
  const fork = ui.forkChat;
  const onForkFromMessage = fork && (({ sessionId, messageId }: { sessionId: string; messageId: string }) => {
    setError(null);
    void fork({ conversationId: sessionId, messageId }).then(
      ({ id }) => session.select({ id, refresh: true }),
      () => setError(t('Could not split this conversation.')),
    );
  });
  return { error, onForkFromMessage };
}

// An initialDraft only seeds the pane. Use the composer's normal write path so a
// reload before the first edit restores the example, including its origin.
function useInsertExampleDraft(session: Session, composer: { current: ChatPaneComposerHandle | null }) {
  const inserted = useRef<Session['sample']>(undefined);
  useEffect(() => {
    if (!session.sample || !composer.current || inserted.current === session.sample) return;
    inserted.current = session.sample;
    composer.current.insertText(session.sample.prompt);
    session.clearSample();
  }, [composer, session]);
}

function AssistantPane<B extends ChatBridge, R>({ ui, useDiscovery, useExampleDraft, useCompose, useComposerVoice, useStop, useGroups, useMark, useSplit, session, inventory, picker, transport, header, onActivityChange, busy, files, audio, audioSettings, hidden, listen, agentPluginsMode, chatDisplay, meetingReview, meeting }: Audio & {
  ui: ChatPanelUi<B, R>; useDiscovery: typeof useChatDiscovery; useExampleDraft: typeof useInsertExampleDraft; useCompose: typeof useComposeRequests; useComposerVoice: typeof useComposerVoiceInput; useStop: typeof useStopRequests; useGroups: typeof useSkillGroups; useMark: typeof useReplyMark; useSplit: typeof useSplitReply;
  session: Session; inventory: Inventory; picker: Picker; transport: Transport; agentPluginsMode: AgentPluginsMode; chatDisplay?: ChatDisplay; meetingReview?: R;
  meeting?: MeetingComposer;
  listen: ReplyListener; files?: ChatBridge['files']; header: React.ReactNode; busy: boolean; onActivityChange: (activity: ChatPaneActivity) => void;
}) {
  const t = ui.useT();
  const conversationId = session.active?.id;
  const { discoveryGroups, onDiscoverySelect, referencesOpen, closeReferences } = useDiscovery({ meeting, skillGroups: useGroups(ui), useT: ui.useT, openPage: ui.openPage, canChooseReferences: canChooseChatReferences(busy, session.loading) });
  const fileAccess = ui.useAttachmentAccess({ bridge: files, conversationId });
  const agents = inventory.agents.filter(isPickerEngine).map(chatPaneAgent);
  const { composerHandle: composer, insertTranscript } = useComposerVoice<ChatPaneComposerHandle>();
  const voice = ui.useChatAudio({ bridge: audio, settings: audioSettings, active: !hidden && !session.loading,
    conversationId, listen, insert: insertTranscript });
  const reviewError = ui.useMeetingReview({ review: meetingReview, conversationId, ready: !busy, composer });
  useExampleDraft(session, composer);
  useCompose(composer);
  const replyActions = useMark({ Mark: ui.ChatSkillMark, messages: session.messages, conversationId, busy });
  useStop(true, () => composer.current?.stopRun());
  const waiting = [session.loading, inventory.loading].some(Boolean);
  const split = useSplit({ ui, session });
  return <>
    <ChatPane useTHook={ui.useT} useChatPaneHook={useDesktopChatPane} transport={transport} conversationId={conversationId ?? null}
      redactUserText={redactChatCredentials} deliverTypedAnswer={typedAnswerDelivery({ conversationId, record: ui.answerChoice })}
      initialMessages={session.messages} onMessagesChange={session.setMessages} onActivityChange={onActivityChange}
      agents={agents} scanningAgents={inventory.loading} onRescanAgents={inventory.rescan}
      selection={localSelection(picker.selection, agents)} onSelectionChange={picker.changeSelection} runContext={(input) => agentRunContext(input, ui.readContext)}
      agentHandle="difm-assistant" workingDirectoryControlPlacement="none" disabled={waiting}
      agentPluginsMode={agentPluginsMode} {...paneDisplay(chatDisplay)} header={header} onConfigureApi={() => ui.openPage('settings?tab=execution-byok')}
      placeholder={t('Ask the assistant to do something…')}
      emptyState={<h1 className="difm-chat-welcome">{t('What can I help you with?')}</h1>}
      {...fileAccess} composerHandle={composer} leadingAccessory={<ChatSteps messages={session.messages} busy={busy} useT={ui.useT} />}
      composerSlots={{ discoveryGroups, onDiscoverySelect,
        footerLeadingAccessory: <><ui.ChatAddFolder disabled={waiting} onPick={(path) => composer.current?.addFolders({ folders: [path] })} />{meeting?.indicator}{voice.controls}</> }}
      renderMessageActions={replyActions} onForkFromMessage={split.onForkFromMessage}
      footer={<div className="difm-chat-notices">
        {voice.status}
        {meeting?.message}
        <ChatTurnStatus ui={ui} transport={transport} busy={busy} messages={session.messages} />
        {ui.ChatMemoryReceipt && <ui.ChatMemoryReceipt messages={session.messages} />}
        <ui.ChatQueueFooter busy={busy} />
        <ChatNotices ui={ui} retry={session.retry} notices={[split.error, reviewError, inventory.error, session.error, picker.saveError ? t('Could not save your agent selection.') : null]} />
      </div>}
    />
    <ChatReferences open={referencesOpen} files={files} conversationId={conversationId} close={closeReferences} Picker={ui.ChatReferencePicker} />
    </>;
}

function ChatReferences({ open, files, conversationId, close, Picker }: {
  open: boolean; files?: ChatFilesBridge; conversationId?: string; close: () => void;
  Picker: ComponentType<{ bridge: ChatFilesBridge; conversationId: string; close: () => void }>;
}) {
  if (!open || !files || !conversationId) return null;
  return <Picker bridge={files} conversationId={conversationId} close={close} />;
}

function useLinkedChat({ hash, session, busy, dock, transcript, ready }: { hash: string;
  session: Session; busy: boolean; dock?: DockControls; transcript: React.RefObject<HTMLDivElement | null>; ready: boolean;
}) {
  const params = new URLSearchParams(hash.split('?')[1]);
  const id = !dock && hash.startsWith('/chat?') ? params.get('conversation') : null;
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
    if (!hash.startsWith('/chat?')) return;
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
    if (!sample || handled.current === sample) return;
    const step = sampleStep({ prompt: sample.prompt, busy, loading: session.loading, empty: !session.messages.length });
    if (step === 'wait') return;
    handled.current = sample;
    if (step === 'create') session.createSample(sample.prompt);
  }, [sample, busy, session]);
}

/**
 * Below the drawer width the past-chats panel is an overlay drawer. Its open state is local and starts
 * closed; the saved `chatHistoryOpen` is never changed by narrowing. A change to the saved value
 * (the toggle's wide-window path, or the assistant's commands) opens or closes the drawer too.
 */
function useHistoryView(history: History, narrow: boolean): History & { overlay: boolean } {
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

function visibleConversation(hidden: boolean, chatId?: string) {
  return hidden ? undefined : chatId;
}

function waitingForChat({ header, meeting, session, selection, t, ui }: { ui: Pick<PanelRoom, 'useT'>;
  header: React.ReactNode; meeting?: MeetingComposer; session: Session; selection: Picker['selection']; t: ReturnType<typeof useT>;
}) {
  return <>{header}<div className="difm-chat-notices">
    {meeting?.indicator}{meeting?.message}
    <ChatNotices ui={ui} retry={session.retry} notices={[session.error, session.loading ? t('Loading chats…') : null,
      !selection ? t('Loading agent selection…') : null]} />
  </div></>;
}

function AssistantChat<B extends ChatBridge, R>({ ui, useProvenance, useHistory, useLink, useSample, useShown, bridge, inventory, dock, history, sample, agentPluginsMode, chatDisplay, meetingReview, meeting, approvalSlot, stopOnExit, cliAccess, ...audio }: Audio & {
  ui: ChatPanelUi<B, R>; useProvenance: typeof useSurfaceProvenance; useHistory: typeof useHistoryView; useLink: typeof useLinkedChat; useSample: typeof useSampleChat; useShown: typeof useShownChat;
  bridge: B; inventory: Inventory; dock?: DockControls; history: History; sample?: Sample; agentPluginsMode: AgentPluginsMode; chatDisplay?: ChatDisplay; meetingReview?: R;
  meeting?: MeetingComposer; approvalSlot: HTMLElement | null; stopOnExit?: ChatStopOnExitPort; cliAccess?: ChatCliAccessPort;
}) {
  const { t, locale } = ui.useI18n();
  const copy = useRef({ t, locale });
  copy.current = { t, locale };
  const listen = useRef<ReplyListener['current']>(null);
  const picker = ui.useAgentPicker({ bridge, agents: inventory.agents, loading: inventory.loading });
  const session = ui.useSessionChats({ history: bridge.history, redact: bridge.redact });
  const view = useHistory(history, ui.useNarrow());
  const provenance = useProvenance();
  const [held, setHeld] = useState<ReadonlyMap<string, readonly HeldMessage[]>>(() => new Map());
  const [activity, setActivity] = useState<ChatPaneActivity>('ready');
  const busy = activity === 'queued' || activity === 'streaming';
  const transcript = useRef<HTMLDivElement>(null);
  useLink({ hash: ui.usePageHash(), session, busy, dock, transcript, ready: Boolean(picker.selection) });
  useSample({ sample, session, busy });
  ui.useAgentPluginExclusions({ bridge, messages: session.messages });
  const chatId = session.active?.id;
  useShown(audio.hidden || session.loading, chatId);
  const transport = useMemo(() => ui.createTransport({ bridge, threadId: chatId ?? '', copy: () => copy.current, onReply: (reply) => listen.current?.(reply), ownWords: provenance.ownWords }), [bridge, chatId, provenance, ui]);
  const header = <ui.AssistantHeader dock={dock} session={session} busy={busy} history={dock ? undefined : view} search={bridge.history?.search}
    settings={<ChatBehaviorSettings ui={ui} history={history} stopOnExit={stopOnExit} cliAccess={cliAccess} display={chatDisplay} />} />;
  return <ui.DesktopChatSurfaces transport={transport} approvals={bridge.approvals} conversationId={chatId}>
    <ui.ChatApprovalNotice approvals={bridge.approvals} visibleConversation={visibleConversation(audio.hidden, chatId)} slot={approvalSlot} />
    <DraftProvenanceContext.Provider value={provenance}><div className="difm-chat-conversation" ref={transcript} {...insertionHandlers(provenance)}>
      {picker.selection && chatId
        ? <ui.ChatQueueBoundary key={chatId + '/' + session.transcriptRevision} conversationId={chatId} redact={bridge.redact} messages={held.get(chatId) ?? []} update={(apply) => setHeld((current) => {
          const next = new Map(current);
          const messages = apply(current.get(chatId) ?? []);
          if (messages.length) next.set(chatId, messages);
          else next.delete(chatId);
          return next;
        })}>
          <AssistantPane ui={ui} useDiscovery={useChatDiscovery} useExampleDraft={useInsertExampleDraft} useCompose={useComposeRequests} useComposerVoice={useComposerVoiceInput} useStop={useStopRequests} useGroups={useSkillGroups} useMark={useReplyMark} useSplit={useSplitReply} session={session} inventory={inventory} picker={picker} busy={busy}
            transport={transport} header={header} onActivityChange={setActivity} files={bridge.files} listen={listen} {...audio}
            agentPluginsMode={agentPluginsMode} chatDisplay={chatDisplay} meetingReview={meetingReview} meeting={meeting} />
        </ui.ChatQueueBoundary>
        : waitingForChat({ header, meeting, session, selection: picker.selection, t, ui })}
    </div></DraftProvenanceContext.Provider>
    {!dock && <ui.ChatHistory session={session} busy={busy} open={view.open} overlay={view.overlay} history={bridge.history} close={view.toggle} />}
  </ui.DesktopChatSurfaces>;
}

export function ChatPanel<B extends ChatBridge, R>({ ui, bridge, inventory, hidden, dock, history, audio, audioSettings, sample, meetingReview, meeting, approvalSlot, drawerHeader, stopOnExit, cliAccess, chatDisplay, agentPluginsMode = 'auto' }: Audio & {
  ui: ChatPanelUi<B, R>; bridge: B | undefined; inventory: Inventory; dock?: DockControls; history: History; sample?: Sample; agentPluginsMode?: AgentPluginsMode; chatDisplay?: ChatDisplay; meetingReview?: R;
  meeting?: MeetingComposer; approvalSlot: HTMLElement | null; stopOnExit?: ChatStopOnExitPort; cliAccess?: ChatCliAccessPort; drawerHeader?: React.ReactNode;
}) {
  const t = ui.useT();
  return <section id={ui.assistantId} tabIndex={dock ? -1 : undefined} className="difm-chat" onClick={(event) => ui.followAnchor(event, true)}
    onAuxClick={(event) => ui.followAnchor(event, true)} aria-label={t(dock ? 'Assistant' : 'Chat')} hidden={hidden} data-view={dock ? 'dock' : 'page'}>
    {drawerHeader}
    {bridge ? <AssistantChat ui={ui} useProvenance={useSurfaceProvenance} useHistory={useHistoryView} useLink={useLinkedChat} useSample={useSampleChat} useShown={useShownChat} bridge={bridge} inventory={inventory} dock={dock} history={history} sample={sample} hidden={hidden} audio={audio} audioSettings={audioSettings}
      agentPluginsMode={agentPluginsMode} chatDisplay={chatDisplay} meetingReview={meetingReview} meeting={meeting} approvalSlot={approvalSlot} stopOnExit={stopOnExit} cliAccess={cliAccess} /> : <div className="difm-chat-conversation">
      {dock && <header className="difm-chat-head"><strong>{t('Assistant')}</strong>
        <ui.IconButton label={t('Close assistant')} icon="close-line" onClick={dock.onClose} /></header>}
      <p className="difm-chat-note">{t('Open Do It For Me in the desktop app to chat.')}</p>
    </div>}
  </section>;
}
