import type { ApprovalAnswer, ApprovalNotice } from './chat-approval.ts';
import type { CalendarBridge } from '../features/calendar/contracts/index.ts';
import type { RecordingBridge } from '../features/meeting/contracts/index.ts';
import type { LiveDocumentCall, TimedLiveDocumentOperation } from './live-document.ts';
import type { LoginsBridge } from './logins.ts';
import type { ActionModesBridge } from './action-modes.ts';
import type { AssistantContext } from './assistant-context.ts';
import type { TrashBridge } from './trash.ts';
import type { ComputerUseBridge } from './computer-use.ts';
import type { CommandBridge } from './commands.ts';
import type { ApiKeysBridge } from './api-keys.ts';
import type { DecksBridge } from './slides.ts';
import type { DesignBridge } from './design.ts';
import type { FilesBridge } from '../features/files/contracts/index.ts';
import type { AudioBridge } from './audio.ts';
/**
 * @file The renderer <-> main contract: the only things the preload exposes.
 *
 * Pure constants and types, with no Electron or Node import, so main, the preload, and the
 * renderer all name one shape. Grow this deliberately: every addition is new reachable surface.
 */
import type { DefaultModelResolution, DiscoveredModel, ModelCatalogSnapshot } from '@jini-ai/core/contracts/agents';
import type { AgentInventoryOption, AgentInventorySummary } from '@jini-ai/core/contracts/agents/inventory';
import type { ActivityBridge } from './activity.ts';
import type { ChatFilesBridge } from './chat-files.ts';
import type { NotesBridge } from './notes.ts';
import type { PdfBridge } from './pdf.ts';
import type { MemoryBridge } from './memory.ts';
import type { SheetsBridge } from './sheets.ts';
import type { LibraryBridge } from './library.ts';
import type { SchedulesBridge } from './schedules.ts';
import type { PhoneRunsBridge } from './phone-runs.ts';
import type { MessagingBridge } from './messaging.ts';
import type { NotificationsBridge } from './notifications.ts';
import type { TasksBridge } from './tasks.ts';
import type { SkillsBridge } from './skills.ts';
import type { SecretsBridge } from './secrets.ts';
import type { ViewsBridge } from './views.ts';
import type { SetupBridge } from './workspace-setup.ts';
import type { BackupBridge } from './workspace-backup.ts';
import type { AppDataBridge } from './app-data.ts';
import type { PluginBridge } from './plugins.ts';
import type { ExternalMcpBridge } from './external-mcp.ts';
import type { RunAgentInput } from '@ag-ui/core';
import type { ChatAgUiFrame, ChatAgUiRequest } from './chat-ag-ui.ts';
import type { ChatSearchHit } from './chat-search.ts';
import type { ChatMessage } from '@jini-ai/chat';
import type { ConversationSummary } from '@jini-ai/daemon/host';
import type { WorkspaceContext } from './workspace-context.ts';

/** IPC channel answering with the app's version string. */
export const APP_VERSION_CHANNEL = 'difm:app:get-version';

/** Global the preload installs on `window` (via `contextBridge.exposeInMainWorld`). */
export const BRIDGE_GLOBAL = 'difm';

export const CHAT_CHANNELS = {
  start: 'difm:chat:start',
  redact: 'difm:chat:redact',
  stop: 'difm:chat:stop',
  liveDocument: 'difm:chat:live-document',
  detach: 'difm:chat:detach',
  event: 'difm:chat:event',
  inventory: 'difm:chat:inventory',
  inventoryChanged: 'difm:chat:inventory-changed',
  rescan: 'difm:chat:rescan-agents',
  readSelection: 'difm:chat:read-selection',
  saveSelection: 'difm:chat:save-selection',
  listConversations: 'difm:chat:list-conversations',
  createConversation: 'difm:chat:create-conversation',
  loadConversation: 'difm:chat:load-conversation',
  renameConversation: 'difm:chat:rename-conversation',
  deleteConversation: 'difm:chat:delete-conversation',
  historyChanged: 'difm:chat:history-changed',
  agentPluginExclusions: 'difm:chat:agent-plugin-exclusions',
} as const;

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
}

export const MAX_CHAT_PROMPT_LENGTH = 32_000;

export type ChatSurfaceEvent = { readonly kind: 'ext'; readonly name: 'a2ui' | 'mcp-ui'; readonly data: unknown };

/** Jini's chat usage strip event: the Agent Plugins guiding this chat, with its per-chat decision and exclusions. */
export type ChatAgentPluginsEvent = { readonly kind: 'ext'; readonly name: 'agent_plugins'; readonly data: {
  readonly conversationId: string; readonly state: { readonly decision: unknown; readonly excluded: readonly string[] };
  readonly plugins: readonly { readonly id: string; readonly name: string }[];
} };

export type ChatReplyEvent = ChatSurfaceEvent | ChatAgentPluginsEvent | { readonly kind: 'status'; readonly code: 'run_terminal'; readonly label: string };

export interface ConversationBridge {
  search?: (input: { query: string }) => Promise<ChatSearchHit[]>;
  list: () => Promise<readonly ConversationSummary[]>;
  create: () => Promise<ConversationSummary>;
  load: (input: { conversationId: string }) => Promise<ChatMessage[]>;
  rename: (input: { id: string; title: string }) => Promise<void>;
  remove?: (input: { id: string }) => Promise<void>;
  onChanged?: (input: { listener: () => void }) => () => void;
}

export interface ChatBridge {
  approvals?: {
    recordDecision: (input: ApprovalAnswer) => Promise<unknown>;
    readPending: () => Promise<ApprovalNotice | null>;
    onChanged: (input: { listener: () => void }) => () => void;
  };
  redact?: (text: string) => Promise<string>;
  /** Saves the Agent Plugins removed from a chat's "Using:" strip so later turns skip them. */
  excludeAgentPlugins?: (input: { conversationId: string; excluded: readonly string[] }) => Promise<void>;
  agUiIpc?: {
    start: (input: ChatAgUiRequest) => Promise<void>;
    detach: (input: { deliveryId: string }) => Promise<void>;
    onEvent: (input: { listener: (frame: ChatAgUiFrame) => void }) => () => void;
  };
  agUiHttp?: (input: { input: RunAgentInput; signal: AbortSignal }) => Promise<Response>;
  stop: (input: { runId: string }) => Promise<void>;
  liveDocument?: (input: LiveDocumentCall) => Promise<TimedLiveDocumentOperation | undefined>;
  listAgents: () => Promise<DesktopAgentSummary[]>;
  rescanAgents: () => Promise<DesktopAgentSummary[]>;
  onAgentsChanged?: (input: { listener: (agents: DesktopAgentSummary[]) => void }) => () => void;
  readSelection: () => Promise<AgentSelection | null>;
  onSelectionChanged?: (input: { listener: () => void }) => () => void;
  saveSelection: (input: AgentSelection) => Promise<void>;
  history?: ConversationBridge;
  files?: ChatFilesBridge;
  openPublicLink?: (input: { url: string }) => Promise<void>;
}

/** What the renderer may ask main for. */
export interface DifmBridge {
  readonly getAppVersion: () => Promise<string>;
  readonly chat: ChatBridge;
  readonly activity?: ActivityBridge;
  readonly mcp: ExternalMcpBridge;
  readonly plugins: PluginBridge;
  readonly tasks: TasksBridge;
  readonly commands?: CommandBridge;
  readonly trash?: TrashBridge;
  readonly actionModes?: ActionModesBridge;
  readonly computerUse?: ComputerUseBridge;
  readonly recording?: RecordingBridge;
  readonly appData: AppDataBridge;
  readonly setup?: SetupBridge;
  readonly backups?: BackupBridge;
  readonly views?: ViewsBridge;
  readonly decks?: DecksBridge;
  readonly design?: DesignBridge;
  readonly files?: FilesBridge;
  readonly secrets: SecretsBridge;
  readonly logins?: LoginsBridge;
  readonly apiKeys?: ApiKeysBridge;
  readonly skills?: SkillsBridge;
  readonly pdf: PdfBridge;
  readonly memory: MemoryBridge;
  readonly notes: NotesBridge;
  readonly library: LibraryBridge;
  readonly sheets?: SheetsBridge;
  readonly calendar?: CalendarBridge;
  readonly schedules?: SchedulesBridge;
  readonly notifications?: NotificationsBridge;
  readonly messaging?: MessagingBridge;
  readonly phoneRuns?: PhoneRunsBridge;
  readonly audio?: AudioBridge;
}
