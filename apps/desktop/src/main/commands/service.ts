import { operationLog, type MeasureWork } from '../composition/bridges/admin-storage.ts';
import { CommandRefusal } from '@difm/commands';
import { addressableCommand } from './route-addresses.ts';
import type { RouteAddresses } from '../route-addresses.ts';
import { approvalLifetimeMs, approvalRows, approvalTitle, browserAccessInput } from '@difm/contracts';
import type { BrowserAccess, ApprovalProposal, ApprovalRelay, ApprovalRelayRequest, CommandCaller, PhoneScope, PhoneReviewRequest } from '@difm/contracts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { CommandRegistry, defineCommand, type Approval, type RunCommandOperation } from '@difm/commands';
import type { WebContents } from 'electron';
import { z } from 'zod';
import type { AssistantAction } from '../../contracts/assistant-context.ts';
import { redactData, redactSecrets } from '../../contracts/redaction.ts';
import { COMMAND_CHANNELS, type CommandUiState, type PageHistoryDirection, type PageNavigation } from '../../contracts/commands.ts';

export type { CommandCaller };
export const command = defineCommand<CommandCaller>();
export type DesktopRegistry = CommandRegistry<CommandCaller>;
export const userCall = (): CommandCaller => ({ actor: 'user', origin: 'renderer', scope: 'desktop', turn: randomUUID() });

export async function approveOnPhone(phone: PhoneScope, request: PhoneReviewRequest, signal: AbortSignal, refused: Approval['refused']) {
  const decision = await phone.confirmReview(request, signal);
  if (decision.confirmed) return true;
  if (decision.result.reason === 'reject') refused?.('declined');
  if (decision.result.reason === 'expired') refused?.('expired');
  return false;
}

const cardText = (preview: Approval['preview']) => preview
  && [preview.detail, ...(preview.rows ?? []).map(({ label, value }) => `${label} — ${value}`)].filter(Boolean).join('\n');

function phoneApproval(proposal: Approval, caller: CommandCaller) {
  const phone = caller.chatScope?.phone;
  const destructive = proposal.risk === 'destructive';
  if (!phone || !caller.signal || (!destructive && proposal.risk !== 'external')) return;
  const args = z.record(z.string(), z.unknown()).parse(proposal.payload);
  const about = cardText(proposal.preview) || proposal.description;
  return approveOnPhone(phone, { connectionLabel: 'Do It For Me', remoteName: proposal.command,
    title: approvalTitle(proposal), about, arguments: args, destructive }, caller.signal, proposal.refused);
}

function reviewDetails(preview: Approval['preview']) {
  const detail = preview?.detail;
  return [...(detail ? [{ label: 'Review', value: detail }] : []), ...(preview?.rows ?? [])];
}

function browserAccessChoice({ preview, chooseBrowserAccess }: Approval): Pick<ApprovalProposal, 'browserAccessChoice'> {
  if (!preview?.browserAccess || !chooseBrowserAccess) return {};
  return { browserAccessChoice: { value: preview.browserAccess, accepted: chooseBrowserAccess } };
}

// Original policy before the schedule changes below.
/** A metered lookup charges the person's provider account, so no schedule grant can cover it. */
/** A metered lookup charges the person's provider account, so an unquoted read always asks. */
export function meteredSubject({ command: id, payload, preview }: Approval): Pick<ApprovalProposal, 'approvalSubject'> {
  if (id !== 'plugin.callRead') return {};
  return { approvalSubject: { toolId: id, target: payload, revision: preview?.revision ?? '', quote: preview?.quote,
    // Allow comes back once the plugin supplies a price for the schedule to check against its limit.
    spends: !preview?.quote,
    title: 'Read with this plugin?', rows: approvalRows(payload) } };
}

function commandCard(proposal: Approval, signal: AbortSignal, info: ReturnType<DesktopRegistry['describe']>): ApprovalProposal {
  return {
    signal, refused: proposal.refused, input: proposal.payload, danger: proposal.risk === 'destructive',
    descriptor: { id: proposal.command, inputSchema: info?.inputSchema, metadata: {
      title: approvalTitle(proposal),
      // The registry's description is the quote, else the command's summary.
      summary: proposal.description,
      actionVerb: proposal.preview?.confirmLabel ?? proposal.copy?.actionVerb ?? 'Approve',
    } },
    details: reviewDetails(proposal.preview), batchable: proposal.batchable, revision: proposal.preview?.revision,
    ...browserAccessChoice(proposal), ...meteredSubject(proposal),
  };
}

/** A card asked for outside the registry, in the shape the queue draws. */
function queuedCard({ descriptor, input, details = [], danger, refused }: ApprovalProposal): Approval {
  const { title = descriptor.id, summary = '', actionVerb = 'Approve' } = descriptor.metadata ?? {};
  return { id: randomUUID(), command: descriptor.id, description: summary, payload: input ?? {}, refused,
    risk: danger ? 'destructive' : 'external',
    preview: { title, detail: '', confirmLabel: actionVerb,
      rows: details.map(({ label, value, translateValue }) => ({ label, value: String(value), translateValue })) } };
}

function relayApproval(relay: ApprovalRelay | undefined, proposal: Approval, caller: CommandCaller, info: ReturnType<DesktopRegistry['describe']>) {
  const { signal, turn: daemonRunId } = caller;
  if (!signal || caller.actor !== 'agent') return;
  const card = commandCard(proposal, signal, info);
  return caller.chatScope?.approveInChat?.(card) ?? relay?.({
    daemonRunId, proposal: card, signal, refused: proposal.refused, ...legacyReview(proposal),
  });
}

function legacyReview(proposal: Approval) {
  return {
    title: approvalTitle(proposal) ?? 'Approve command',
    detail: cardText(proposal.preview) ?? JSON.stringify(redactData(proposal.payload), null, 2),
    message: redactSecrets({ input: proposal.description }),
  };
}

type Refusal = Parameters<NonNullable<Approval['refused']>>[0];

function trackApproval(proposal: Approval, caller: CommandCaller, request: (review: Approval) => Promise<boolean> | undefined) {
  let refusal: Refusal | undefined;
  const approval = request({ ...proposal, refused: (reason) => {
    refusal = reason;
    proposal.refused?.(reason);
  } });
  return approval && reportApproval(approval, caller, () => refusal);
}

async function reportApproval(approval: Promise<boolean>, caller: CommandCaller, refusal: () => Refusal | undefined) {
  const report = caller.tool?.options?.onApprovalStateChange;
  report?.({ pending: true });
  // A request that fails, such as one made while another card waits, was never answered.
  let decision: 'approved' | 'declined' | 'expired' | 'abandoned' = 'abandoned';
  try {
    const approved = await approval;
    decision = approved ? 'approved' : caller.signal?.aborted ? 'abandoned' : refusal() ?? 'abandoned';
    return approved;
  } finally { report?.({ pending: false, decision }); }
}

type QueueDecision = 'approved' | 'declined' | 'expired' | 'abandoned';

function approvalQueue(changed: () => void) {
  const pending = new Map<string, { proposal: Approval; turn: string; finish: (decision: QueueDecision) => void }>();
  const queue = (proposal: Approval, caller: CommandCaller) => new Promise<boolean>((resolve) => {
    if (caller.signal?.aborted) { resolve(false); return; }
    const abort = () => finish('abandoned');
    // Only the deadline means nobody answered.
    const timer = setTimeout(() => { proposal.refused?.('expired'); finish('expired'); }, approvalLifetimeMs);
    timer.unref();
    const report = caller.tool?.options?.onApprovalStateChange;
    const finish = (decision: QueueDecision) => {
      pending.delete(proposal.id);
      clearTimeout(timer);
      caller.signal?.removeEventListener('abort', abort);
      report?.({ pending: false, decision });
      resolve(decision === 'approved');
      changed();
    };
    pending.set(proposal.id, { proposal, turn: caller.turn, finish });
    report?.({ pending: true });
    caller.signal?.addEventListener('abort', abort, { once: true });
    changed();
  });
  return {
    queue,
    queueCard: (card: ApprovalProposal, daemonRunId = '') => queue(queuedCard(card),
      { actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: daemonRunId, signal: card.signal }),
    list: () => [...pending.values()].map(({ proposal: { chooseBrowserAccess: _chooseBrowserAccess, refused: _refused, ...proposal } }) => redactData(proposal)),
    forRun: (turn: string) => [...pending.values()].filter((entry) => entry.turn === turn)
      .map(({ proposal }) => ({ id: proposal.id, command: redactSecrets({ input: proposal.command }) })),
    answer: ({ id, approved, browserAccess }: { id: string; approved: boolean; browserAccess?: BrowserAccess }, turn?: string) => {
      const request = pending.get(id);
      if (!request || (turn !== undefined && request.turn !== turn)) throw new CommandRefusal('INPUT', 'This command proposal is unavailable.');
      if (approved && browserAccess) {
        if (!request.proposal.chooseBrowserAccess) throw new CommandRefusal('INPUT', 'This approval does not set browser access.');
        request.proposal.chooseBrowserAccess(browserAccess);
      }
      if (!approved) request.proposal.refused?.('declined');
      request.finish(approved ? 'approved' : 'declined');
    },
    close: () => { for (const { finish } of pending.values()) finish('abandoned'); },
  };
}

function rendererRelay<T>({ changed, navigationTarget }: {
  changed: () => void; navigationTarget?: () => WebContents | undefined;
}) {
  let global: T | undefined;
  let tabs = new WeakMap<WebContents, T>();
  return {
    send: <Next extends T>(next: Next, inCurrentTab: boolean) => {
      const target = inCurrentTab ? navigationTarget?.() : undefined;
      if (target) {
        tabs.set(target, next);
        target.send(COMMAND_CHANNELS.changed);
      } else {
        global = next;
        tabs = new WeakMap();
        changed();
      }
      return next;
    },
    read: () => {
      const target = navigationTarget?.();
      return (target && tabs.get(target)) ?? global;
    },
  };
}

export function createDesktopCommands({ db, changed, approve, navigationTarget, runOperation, testAgentSelfApprove = false, measure = (_operation, work) => work() }: {
  db: DatabaseSync; measure?: MeasureWork; changed: () => void; testAgentSelfApprove?: boolean; runOperation?: RunCommandOperation; approve?: ApprovalRelay; navigationTarget?: () => WebContents | undefined;
}) {
  const approvals = approvalQueue(changed);
  let addresses: RouteAddresses | undefined;
  const registry: DesktopRegistry = new CommandRegistry<CommandCaller>({
    decorate: (entry) => addressableCommand(entry, () => addresses),
    newId: randomUUID, now: Date.now, log: operationLog(db, measure), run: runOperation,
    approve: (proposal, caller) => trackApproval(proposal, caller, (review) =>
      phoneApproval(review, caller) ?? relayApproval(approve, review, caller, registry.describe(review.command))) ??
      approvals.queue(proposal, caller),
  });
  registry.register(command({
    id: 'commands.answer', description: 'Record an approval or refusal for a pending workspace command.\nUse when: The owner answers a queued workspace card in the renderer, or the requesting run answers with the explicit test switch enabled.\nDon\'t use when: answering a choice card — use chat.answerChoice instead; asking to approve a browser action — use action.reviewBrowser instead.\nArguments: id (required UUID of the pending approval proposal), approved (required boolean: true to approve, false to decline), browserAccess (optional browserAccessInput value when the approval card allows choosing browser access).\nReturns: Nothing (void).\nSide effects: Resolves the pending approval promise, updates approval queue state, and notifies UI listeners so the waiting command either runs or fails with CommandApprovalError.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if agent response is disabled, INPUT if the proposal expired, belongs to another run, browserAccess is passed when the approval does not support it, or arguments are invalid, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: approve command card, decline pending approval, answer command request. Examples: "Approve the pending command request"; "Decline that command confirmation card".', uiOnly: !testAgentSelfApprove,
    input: z.strictObject({ id: z.uuid(), approved: z.boolean(), browserAccess: browserAccessInput.optional() }), output: z.void(), outputSchema: {}, risk: 'local-reversible',
    apply: (input, { actor, origin, turn }) => {
      if (actor === 'user' && origin === 'renderer') return approvals.answer(input);
      if (testAgentSelfApprove && actor === 'agent' && origin === 'ai-run' && turn) return approvals.answer(input, turn);
      throw new CommandRefusal('HUMAN_REQUIRED');
    },
  }));
  if (testAgentSelfApprove) registry.register(command({
    id: 'commands.pendingApproval', description: 'Test-only command that lists workspace command approvals currently pending for the caller\'s active test run.\nUse when: Running an automated test with testAgentSelfApprove enabled to find the pending approval proposal UUID before calling commands.answer.\nDon\'t use when: Approving or declining a pending command proposal — use commands.answer instead; running outside testAgentSelfApprove test mode — this command is not registered.\nArguments: None (empty object {}).\nReturns: Array of { id, command } objects for pending approvals matching the caller\'s current turn (with command secret-redacted), or an empty array when none are pending or turn is missing.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, or UNAVAILABLE when testAgentSelfApprove is false or the command is disabled.\nKeywords: pending test approvals, list queued approvals, test approval id, command approval queue. Examples: "List pending command approvals for this test run"; "Find the approval ID waiting for the current run".',
    input: z.strictObject({}), output: z.array(z.object({ id: z.uuid(), command: z.string() })), risk: 'read',
    apply: (_, { turn }) => turn ? approvals.forRun(turn) : [],
  }));
  const navigation = rendererRelay<PageNavigation>({ changed, navigationTarget });
  let readDownload: (() => CommandUiState['download']) | undefined;
  const assistant = rendererRelay<NonNullable<CommandUiState['assistant']>>({ changed, navigationTarget });
  const canonicalPage = (page: string) => addresses?.translate('/' + page).canonical.slice(1) ?? page;
  return {
    registry, canonicalPage,
    setDownloadReader: (read: typeof readDownload) => { readDownload = read; },
    setRouteAddresses: (value: RouteAddresses) => { addresses = value; },
    routeAddresses: () => addresses,
    confirm: ({ title, message, detail, signal, daemonRunId, refused }: ApprovalRelayRequest) =>
      approvals.queue({ id: randomUUID(), command: title, description: message, payload: {}, refused,
        preview: { title, detail, confirmLabel: 'Confirm this request' } }, { actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: daemonRunId ?? '', signal }),
    confirmCard: approvals.queueCard,
    navigate: ({ page }: { page: string }) => navigation.send({ id: randomUUID(), page: canonicalPage(page) }, true),
    stepHistory: (direction: PageHistoryDirection, fallbackPage?: string) => navigation.send({ id: randomUUID(), direction, fallbackPage }, true),
    reloadPage: () => navigation.send({ id: randomUUID(), reload: true }, true),
    setAssistant: (action: AssistantAction, { inCurrentTab = false } = {}) => {
      assistant.send({ id: randomUUID(), action }, inCurrentTab);
      return action;
    },
    state: (): CommandUiState => ({ approvals: approvals.list(), navigation: navigation.read() ?? null, assistant: assistant.read(), download: readDownload?.() }),
    answer: approvals.answer, close: approvals.close,
  };
}

export type DesktopCommands = ReturnType<typeof createDesktopCommands>;
