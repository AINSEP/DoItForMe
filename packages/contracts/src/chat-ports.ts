import type { DefaultModelResolution, DiscoveredModel, ModelCatalogSnapshot } from '@jini-ai/core/contracts/agents';
import type { AgentInventoryOption, AgentInventorySummary } from '@jini-ai/core/contracts/agents/inventory';
import type { ChatMessage } from '@jini-ai/chat';
import type { EventLogReplayResult, RunAgentPayload, RunProtocolEvent } from '@jini-ai/protocol';
import type { Caller } from '@difm/commands';
import type { ToolExecutionContext, ToolExecutionOptions } from '@jini-ai/core';
import type { PhoneRunsBridge, PhoneRunStatus, PhoneRunSummary, PhoneRunDetail } from './phone-runs.js';
import type { ChatSearchHit } from './chat-search.js';
import type { AssistantContext } from './assistant-context.js';
import type { PageContextSnapshot } from './page-context.js';
import type { WorkspaceContext } from './workspace-context.js';
import type { DeckRenderOperation, LiveDocumentOperation, LiveDocumentSnapshot, LivePageOperation } from './live-document.js';

export type ChatConversation = { id: string; title: string | null; messageCount: number; createdAt: number; updatedAt: number; pinned?: boolean };

export interface AgentSelection {
  readonly agentId: string;
  readonly model?: string;
  readonly reasoning?: string;
}

export const defaultAgentSelection: AgentSelection = { agentId: 'codex' };

type DesktopModel = AgentInventoryOption & Pick<DiscoveredModel, 'resolvedId'> & Partial<Pick<DiscoveredModel, 'identityKind'>>;

export interface DesktopAgentSummary extends AgentInventorySummary {
  readonly supportsTools: boolean;
  readonly models: readonly DesktopModel[];
  readonly modelCatalog?: Omit<ModelCatalogSnapshot, 'models' | 'diagnostics' | 'defaultSelectionId'>;
  readonly defaultModelResolution?: Extract<DefaultModelResolution, { status: 'resolved' }>;
  readonly fullCliAccessNote?: string;
  /** The picker must not choose a model for this engine by itself. */
  readonly requireExplicitModelChoice?: boolean;
}

export type ChatSurfaceEvent = { readonly kind: 'ext'; readonly name: 'a2ui' | 'mcp-ui'; readonly data: unknown };

/** Jini's chat usage strip event: the Agent Plugins guiding this chat, with its per-chat decision and exclusions. */
export type ChatAgentPluginsEvent = { readonly kind: 'ext'; readonly name: 'agent_plugins'; readonly data: {
  readonly conversationId: string; readonly state: { readonly decision: unknown; readonly excluded: readonly string[] };
  readonly plugins: readonly { readonly id: string; readonly name: string }[];
} };

type ChatDisplayEvent = Extract<NonNullable<ChatMessage['events']>[number], { kind: 'usage' | 'thinking' | 'tool_use' | 'tool_result' }>;
export type ChatReplyEvent = ChatDisplayEvent | ChatSurfaceEvent | ChatAgentPluginsEvent | { readonly kind: 'status'; readonly code: 'run_terminal' | 'max_tool_turns' | 'output_limit'; readonly label: string };

export interface ConversationBridge {
  search?: (input: { query: string }) => Promise<ChatSearchHit[]>;
  list: () => Promise<readonly ChatConversation[]>;
  create: () => Promise<ChatConversation>;
  load: (input: { conversationId: string }) => Promise<ChatMessage[]>;
  rename: (input: { id: string; title: string }) => Promise<void>;
  remove?: (input: { id: string }) => Promise<void>;
  onChanged?: (input: { listener: () => void }) => () => void;
}


export const editableViewComponentId = 'difm.editable-view';

/** Task and schedule hosts stop and attach using the same daemon run identity. */
export interface ChatRunStreamPort {
  stream(input: { runId: string; onEvent: (event: RunProtocolEvent) => void }):
    Promise<{ kind: 'ok'; unsubscribe: () => void } | Exclude<EventLogReplayResult, { kind: 'ok' }>>;
}

export type ChatRunControl = { runId: string };
export type ChatToolProfile = 'full' | 'memory' | 'skills' | 'phone' | 'none';
export type ChatRunCaller = Caller & { tool?: { context: ToolExecutionContext; options?: ToolExecutionOptions } };

/** Extension tools receive the caller's context, not a global desktop service or raw credential store. */
export type ChatScopeReader<Scope> = (input: ChatRunControl) => Scope | null;
export type ChatChoice = { title: string; prompt: string; options?: readonly { label: string; value: string }[]; signal: AbortSignal };
export type AskChatChoice = (input: ChatChoice) => Promise<{ choice: string } | { text: string } | undefined>;
export interface ChatContextSlot {
  workspace?: WorkspaceContext;
  assistantContext?: AssistantContext;
  activeOfficeId?: string;
  activeViewId?: string;
  libraryChatId?: string;
  selectWorkspaceSection?: (section: string) => void;
  openPage?: (page: string) => void;
  chooseInChat?: AskChatChoice;
}

/** Documents provides deck types; only the initiating renderer can claim the live request. */
export interface ChatDocumentSlot<Deck, Format extends string> {
  liveDocument?: (operation: Extract<LiveDocumentOperation, { type: 'read' | 'update' }>, signal: AbortSignal) => Promise<LiveDocumentSnapshot | undefined>;
  saveLiveDocument?: (operation: Extract<LiveDocumentOperation, { type: 'save' }>, signal: AbortSignal) => Promise<number>;
  renderDeck?: (operation: DeckRenderOperation<Deck, Format>, signal: AbortSignal) => Promise<Uint8Array>;
  pageControl?: (input: Omit<LivePageOperation, 'type'>, signal?: AbortSignal) => Promise<{ result: unknown; snapshot?: PageContextSnapshot }>;
  reloadPage?: () => void;
}

export type PhoneApprovalTarget = { id: string; expiresAt: number };
export type PhoneDecision = 'approve' | 'reject';
export type PhoneAttachment = { name: string; mime: string; base64: string };
export type PhoneDelivery = { kind: 'delivered'; messageId: string; confirmation?: 'accepted' }
  | { kind: 'permanent-failure' | 'confirmed-no-effect' | 'uncertain' };
export type PhoneRoute = {
  channel: string; pairing: { id: string }; signal: AbortSignal;
  current: () => boolean;
  send: (input: { text: string; approval?: PhoneApprovalTarget }) => Promise<{ kind: PhoneDelivery['kind'] }>;
  attach: (attachment: PhoneAttachment) => Promise<PhoneDelivery>;
};
export type PhoneReviewRequest = { connectionLabel: string; remoteName: string; arguments: Record<string, unknown>; destructive: boolean;
  /** What a person reads: the card's title and the reviewed record. The tool name is still what is saved. */
  title?: string; about?: string };
export type PhoneReviewDecision = { confirmed: true } | { confirmed: false; result: { cancelled: true; reason: string } };
export type PhoneReviewSlot = (input: { context: { signal: AbortSignal }; request: PhoneReviewRequest }) => Promise<PhoneReviewDecision>;
export type PhoneScope = {
  id: string; signal: AbortSignal; check: () => void; confirm: PhoneReviewSlot;
  recordActivity: (payload: RunAgentPayload) => void;
  confirmReview: (request: PhoneReviewRequest, signal: AbortSignal) => Promise<PhoneReviewDecision>;
};
export type PhoneRunHistoryPort = Pick<PhoneRunsBridge, 'list' | 'detail' | 'stop' | 'decide'>;
export type PhoneRunStatusWriter = (id: string, status: PhoneRunStatus, result: string) => void;

export type ChatFailureReporter = (failure: { operation: string; error: unknown }) => unknown;

/** Messaging hands over a paired route; Chat starts and persists the scoped run. */
export interface PhoneExecutionPort {
  isAgentInstalled(input: { id: string }): boolean;
  host: {
    startTurn(input: { prompt: string; agentId: string }, options: {
      model?: string; reasoning?: string;
      scope: { externalWritesAllowed: false; toolProfile: 'phone'; phone: PhoneScope; libraryChatId: string };
    }): Promise<{ runId: string }>;
    lifecycle: ChatRunStreamPort & {
      cancel(input: { runId: string; reason: string }): Promise<unknown>;
      waitForTerminal(input: { runId: string }, options: { signal: AbortSignal }): Promise<unknown>;
    };
  };
}

/** Internal continuation for a command already represented in chat by its public call. */
export const commandDispatchId = 'difm_command_dispatch';
export const commandToolIds = ['search_tools', 'describe_tool', 'execute_delegated_tool', 'execute_readonly_delegated_tool'] as const;

/** Only streams and events bypass the command catalog. */
export interface ChatTransportPort {
  agUiIpc?: {
    start(input: import('./chat-ag-ui.js').ChatAgUiRequest): Promise<void>;
    detach(input: { deliveryId: string }): Promise<void>;
    onEvent(input: { listener: (frame: import('./chat-ag-ui.js').ChatAgUiFrame) => void }): () => void;
  };
  agUiHttp?: (input: { input: import('@ag-ui/core').RunAgentInput; signal: AbortSignal }) => Promise<Response>;
  stop(input: ChatRunControl): Promise<void>;
}

export type SetupEngine = {
  id: string;
  name: string;
  command: string;
  launchPath?: string;
  status: 'missing-cli' | 'ok' | 'missing' | 'unknown';
};


export interface ChatAppValues {
  read(input: { key: string }): unknown;
  set(input: { key: string; value: unknown }): void;
  setAll(input: { entries: [string, unknown][] }): void;
}

export type ChatSurfaceUpgrade = {
  blockType: string; rows: string; unitField?: string; unitPrefix?: string;
  columns: readonly { field: string; label: string; showUnit?: boolean }[];
  chart?: { name: string; value: string; comparison?: string; series: string; comparisonSeries?: string };
  source?: { field: string; label: string };
};

export interface ChatRendererDelivery {
  ipc?: {
    open: NonNullable<ChatTransportPort['agUiIpc']>['start'];
    close: NonNullable<ChatTransportPort['agUiIpc']>['detach'];
    listen: NonNullable<ChatTransportPort['agUiIpc']>['onEvent'];
  };
  readHttp?: ChatTransportPort['agUiHttp'];
  cancel: ChatTransportPort['stop'];
  viewChanged: (revision: unknown) => void;
}

export type ChatOperationDispatcher = <T>(operation: string, work: () => T | Promise<T>) => Promise<T>;

export interface PhoneRunIngress {
  receive(input: { route: PhoneRoute; text: string }): Promise<void>;
  stop(): void;
  drain(): Promise<PromiseSettledResult<unknown>[]>;
}

export interface PhoneArtifactSlot {
  read(input: { id: string }): Promise<Uint8Array | undefined>;
  file(id: string): Pick<import('./library-model.js').LibraryItem, 'source' | 'size' | 'mime'> | undefined;
  save(input: { name: string; bytes: Uint8Array; limit: number; validate: () => void }): Promise<{ id: string; name: string }>;
  pdf(text: string): Uint8Array | Promise<Uint8Array>;
  png(svg: string): Uint8Array | Promise<Uint8Array>;
}

/** The desktop/phone shells query Chat's store without owning its schema. */
export interface PhoneRunQueryPort {
  list(before?: number): { runs: PhoneRunSummary[]; next?: number };
  detail(id: string): PhoneRunDetail;
}

export type PhoneRunRecord = Pick<PhoneRunSummary, 'id' | 'channel' | 'title' | 'at'> & {
  pairingId: string; thread: string; prompt: string;
};
export interface PhoneRunPersistencePort extends PhoneRunQueryPort {
  create(run: PhoneRunRecord): void;
  finish: PhoneRunStatusWriter;
  activity(runId: string, label: string, detail: string): void;
  file(runId: string, id: string, name: string): void;
  previous(thread: string): { prompt: string; result: string }[];
}

export interface ChatAttachmentLibraryPort {
  get(input: { id: string }): import('./library-model.js').LibraryItem | undefined;
  links(input: { id: string }): readonly import('./library-model.js').LibraryLink[];
  saveChatBatch(input: { conversationId: string; files: import('./chat-files.js').ChatFile[] }): Promise<import('./library-model.js').LibraryItem[]>;
  readChatImage(item: import('./library-model.js').LibraryItem): Promise<Uint8Array | undefined>;
}

export type ChatPluginUsage = ChatAgentPluginsEvent['data'];
export interface ChatPluginTurnSlot {
  turnId: string;
  signal?: AbortSignal;
  ask?: (input: { matches: readonly { id: string; name: string; why: string }[]; signal: AbortSignal }) => Promise<boolean>;
  notice?: (text: string) => void;
  usage?: (usage: ChatPluginUsage) => void;
}

export interface ChatApprovalNoticePort {
  readPending(): Promise<import('./chat-approval.js').PendingApproval | null>;
  onChanged(input: { listener: () => void }): () => void;
}

export type ChatNativeRun = {
  cwd: string;
  calls: Map<string, { name: string; input: unknown }>;
  pending: Set<Promise<unknown>>;
};
