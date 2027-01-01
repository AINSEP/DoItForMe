import type { ToolDescriptor } from '@jini-ai/core';
import type { SurfaceDetail } from '@jini-ai/core/contracts/cards';
import type { BrowserAccess } from './browser-access.js';
import type { ApprovalPlan } from './chat-approval.js';
import type { ApprovalSubject } from './schedule-approvals.js';
import type { BrowserControl } from './browser-control.js';
import type { ChatContextSlot, ChatDocumentSlot, ChatRunCaller, ChatToolProfile, PhoneScope } from './chat-ports.js';
import type { DeckExportFormat, SlideDeck } from './slides.js';
import type { Claim } from './task-run-types.js';
import type { WorkspaceContext } from './workspace-context.js';

export type ApprovalProposal = {
  descriptor: Pick<ToolDescriptor, 'id' | 'inputSchema' | 'metadata'>;
  input?: unknown;
  details?: readonly (SurfaceDetail & { translateValue?: boolean })[];
  detailsAreComplete?: true;
  danger?: boolean;
  timeoutMs?: number;
  /** `revisions` holds, per action, the state of its target when the checklist was shown. */
  batch?: ApprovalPlan & { accepted: (indices: number[]) => void; revisions?: readonly (string | undefined)[] };
  /** The target's state on this card. A checklist grant applies only while it is unchanged. */
  revision?: string;
  browserAccessChoice?: { value: BrowserAccess; accepted: (value: BrowserAccess) => void };
  /** Trusted provider identity for a chat-wide grant. Never supplied by the model. */
  rememberKey?: string;
  batchable?: false;
  /** What a schedule grant would cover. Only the relay of a scheduled run reads it. */
  approvalSubject?: ApprovalSubject;
  remember?: { label: string; accepted: () => void };
  signal: AbortSignal;
  refused?: ReportApprovalRefusal;
};

/** Why a review was not accepted. Sources that cannot know stay silent; the answer itself stays boolean. */
export type ReportApprovalRefusal = (reason: 'declined' | 'expired') => void;

export type AskChatApproval = (proposal: ApprovalProposal) => Promise<boolean>;
/** Only an absent chat returns undefined. A declined or stopped review resolves to false. */
/** `runId` names the run asking. Without it, only a lone chat run may show the card. */
export type ActiveChatApproval = (proposal: ApprovalProposal, runId?: string) => Promise<boolean> | undefined;
export type ChatApproval = { title: string; message: string; detail: string; signal: AbortSignal; refused?: ReportApprovalRefusal };
export type ApprovalRelayRequest = ChatApproval & { daemonRunId?: string; proposal?: ApprovalProposal };

/** Undefined means no live chat owns this approval and the caller may use its fallback. */
export type ApprovalRelay = (request: ApprovalRelayRequest) => Promise<boolean> | undefined;

export type FileGrantScope = {
  approvedFileIds?: readonly string[];
  activeFileIds?: readonly string[];
};

export type RunWorkspaceState = FileGrantScope & Pick<ChatContextSlot, 'assistantContext' | 'activeOfficeId' | 'activeViewId'> & {
  workspace?: WorkspaceContext;
  workspaceChangedAt?: number;
};

/** The live command context, excluding engine planning, resume and plugin turn state. */
export type CommandRunContext = RunWorkspaceState & ChatContextSlot & ChatDocumentSlot<SlideDeck, DeckExportFormat> & {
  externalWritesAllowed: boolean;
  /** Every external call that is not a read shows a card in this run. */
  approveInChat?: AskChatApproval;
  browserChat?: true;
  browserFixture?: true;
  browserControl?: BrowserControl;
  browserAccess?: BrowserAccess;
  scheduled?: true;
  /** Set on a schedule's own run: true when a person allowed this request for it. */
  scheduleApproval?: (subject: ApprovalSubject) => boolean | Promise<boolean>;
  channelMessage?: true;
  phone?: PhoneScope;
  toolProfile?: ChatToolProfile;
  attachedFileIds?: readonly string[];
  documentRefs?: readonly string[];
};

export type CommandCaller = ChatRunCaller & {
  skill?: string;
  chatScope?: CommandRunContext;
  timeZone?: string;
  historyAccess?: (id: string) => boolean;
};

/** Run attributes Tasks uses to authorize invocation and fence external reads. */
export type TaskInvocationScope = {
  task?: Claim;
  ocrVision?: true;
  phone?: { check(): void };
};

export type TaskRunCancel = (input: { runId: string; reason: string }) => Promise<unknown> | undefined;

/** Browser receives only the selected provider, conversation and current approval callback. */
export type BrowserTurnGrant = Pick<CommandRunContext, 'browserControl' | 'browserAccess' | 'libraryChatId' | 'approveInChat'>;

/** Paid plugin actions receive a fresh projection of authorization and media access. */
export type PluginTurnGrant = FileGrantScope & Pick<CommandRunContext,
  'libraryChatId' | 'toolProfile' | 'approveInChat' | 'scheduled' | 'channelMessage'> & {
  phone?: { check(): void };
  task?: true;
  reportProgress?: (message: string) => void;
};

export type ScopedCommandContext = CommandRunContext & Pick<TaskInvocationScope, 'task' | 'ocrVision'> & {
  skillLearning?: true;
  memoryQuery?: string;
  reportCommand?: (id: string) => void;
};

export type PluginDiscoveryGrant = {
  toolProfile?: ChatToolProfile;
  agentPlugins?: { turnId: string };
};
