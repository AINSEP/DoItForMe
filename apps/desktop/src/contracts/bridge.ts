import type { ObservabilityReply, ObservabilityRequest } from './observability.ts';
import type { EventLinkDesktopBridge } from './event-links.ts';
import type { ApprovalAnswer, PendingApproval } from './chat-approval.ts';
import type { CalendarBridge } from '@difm/contracts/calendar';
import type { RecordingBridge } from '@difm/contracts/recording';
import type { LiveDocumentCall, TimedLiveDocumentOperation } from './live-document.ts';
import type { LoginsBridge } from './logins.ts';
import type { ActionModesBridge } from './action-modes.ts';
import type { AssistantContext } from './assistant-context.ts';
import type { TrashBridge } from './trash.ts';
import type { ComputerUseBridge } from './computer-use.ts';
import type { CommandBridge } from './commands.ts';
import type { ApiKeysBridge } from './api-keys.ts';
import type { DecksBridge } from './slides.ts';
import type { FilesBridge } from './files.ts';
import type { AudioBridge } from './audio.ts';
/**
 * @file The renderer <-> main contract: the only things the preload exposes.
 *
 * Pure constants and types, with no Electron or Node import, so main, the preload, and the
 * renderer all name one shape. Grow this deliberately: every addition is new reachable surface.
 */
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
import type { WorkspaceContext } from '@difm/contracts';

import type { AgentSelection, ChatTransportPort, ConversationBridge, DesktopAgentSummary } from '@difm/contracts';
export { defaultAgentSelection } from '@difm/contracts';
export type { AgentSelection, ChatAgentPluginsEvent, ChatReplyEvent, ChatSurfaceEvent, ConversationBridge, DesktopAgentSummary } from '@difm/contracts';

export interface ChatBridge extends ChatTransportPort {
  approvals?: {
    recordDecision: (input: ApprovalAnswer) => Promise<unknown>;
    readPending: () => Promise<PendingApproval | null>;
    onChanged: (input: { listener: () => void }) => () => void;
  };
  redact?: (text: string) => Promise<string>;
  /** Saves the Agent Plugins removed from a chat's "Using:" strip so later turns skip them. */
  excludeAgentPlugins?: (input: { conversationId: string; excluded: readonly string[] }) => Promise<void>;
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

/** The renderer's answer after it held its window to save: one way, so it is sent even while the page leaves. */
export const UNLOAD_SETTLED_CHANNEL = 'difm:window:unload-settled';

export interface UnloadBridge {
  readonly settled: (input: { saved: boolean }) => void;
}

/** What the renderer may ask main for. */
export interface DifmBridge {
  readonly getAppVersion: () => Promise<string>;
  readonly chat: ChatBridge;
  readonly unload?: UnloadBridge;
  readonly activity?: ActivityBridge;
  readonly observability?: (request: ObservabilityRequest) => Promise<ObservabilityReply>;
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
  readonly eventLinks?: EventLinkDesktopBridge;
  readonly notifications?: NotificationsBridge;
  readonly messaging?: MessagingBridge;
  readonly phoneRuns?: PhoneRunsBridge;
  readonly audio?: AudioBridge;
}

export { APP_VERSION_CHANNEL, BRIDGE_GLOBAL, CHAT_CHANNELS, MAX_CHAT_PROMPT_LENGTH } from '@difm/contracts';
