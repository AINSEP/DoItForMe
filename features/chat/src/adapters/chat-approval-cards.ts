import { randomUUID } from 'node:crypto';
import { SURFACE_DISMISSED_PARAM, SURFACE_EXCHANGE_ID_PARAM, SURFACE_TYPED_ANSWER_PARAM } from '@jini-ai/core';
import type { HumanConfirmSpec } from '@jini-ai/core/contracts/site/human-confirm';
import { createTimeoutScheduler } from '@jini-ai/daemon/scheduler';
import { createSurfaceExchangeStore } from '@jini-ai/daemon/surface-exchanges';
import { requireHumanConfirm } from '@jini-ai/daemon/surface-exchanges/human-confirm';
import { createSystemClock } from '@jini-ai/platform/system';
import type { UIResource, UIResourceUri } from '@jini-ai/protocol/mcp-ui';
import { askChoice } from '@jini-ai/mcp/tools/ask-choice';
import { buildConfirmationSurface, buildFormSurface, buildOutcomeSurface, toolApprovalConfirmation } from '@jini-ai/ui/mcp-ui/surfaces';
import { approvalFormMeta, approvalLifetimeMs, approvalTool, approvalUriPrefix, type ApprovalAnswer, type ApprovalNotice, type ApprovalProposal } from '@difm/contracts';
import { browserAccessDetail, browserAccessOptions, redactData, type ChatChoice } from '@difm/contracts';
import type { QuestionForm } from '@jini-ai/chat/core';
import { approvalWaiting } from './approval-waiting.ts';
import { approvalKey, chatApprovalGrants, type GrantScope } from './chat-approval-grants.js';
import type { ChatAgUiTurn as Turn } from './chat-ag-ui-turn.ts';
type ChatAgUiTurn = Pick<Turn, 'approvalOpened' | 'messageId' | 'approvalClosed' | 'terminal' | 'lifetime' | 'owner' | 'threadId' | 'runId' | 'daemonRunId'>;

type Result = 'Approval granted.' | 'Approval declined.' | 'This approval is no longer available.';
const unavailable: Result = 'This approval is no longer available.';
const app = { appName: 'DoItForMe', appVersion: '1' };
type RecordOutcome = (cardId: string, resource: UIResource) => void;

type Text = (key: string, vars?: Record<string, string>) => string;
type Pending = ApprovalNotice & { runId?: () => string; retry?: (again: boolean) => void; refused?: ApprovalProposal['refused']; signal: AbortSignal; canRemember: boolean; title: string; choice?: true; selection?: (answer: ApprovalAnswer['answer']) => (() => void) | undefined };
type Store = ReturnType<typeof createSurfaceExchangeStore>;
type Ports = { grants: ReturnType<typeof chatApprovalGrants>; changed: () => void; locale: () => string; t: Text; surfaceExchanges: Store; pending: Map<string, Pending> };
type Ask = { turn: ChatAgUiTurn; proposal: ApprovalProposal; record: RecordOutcome };
type Choose = { turn: ChatAgUiTurn; proposal: ChatChoice; record: RecordOutcome };

function reviewData<T>(value: T): T {
  const safe = JSON.stringify(redactData(value));
  // Keep directional controls visible in an approval, including ones supplied by an external tool.
  return JSON.parse(safe.replace(/[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,
    (character) => `\\\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`));
}

// The signing plan's rows already list every value by its printed label. The shared list of arguments
// left out would show a form's internal field names, which stay under View raw.
function signingDisclosure({ input, t }: { input: unknown; t: Text }) {
  return { label: t('View raw'), details: [{ label: t('Input'), value: JSON.stringify(input, null, 2), format: 'code' as const }] };
}

function cardSpec(proposal: ApprovalProposal, locale: string, t: Text) {
  const { descriptor, input, details } = reviewData({ descriptor: proposal.descriptor, input: proposal.input, details: proposal.details });
  const metadata = descriptor.metadata;
  const signing = descriptor.id === 'pdf.fill_and_sign';
  const spec = toolApprovalConfirmation({
    descriptor: { ...descriptor, metadata: metadata && { ...metadata, title: metadata.title && t(metadata.title),
      summary: metadata.summary && t(metadata.summary), actionVerb: metadata.actionVerb && t(metadata.actionVerb) } },
    input,
    details: details?.map(({ translateValue, ...row }) => ({
      ...row, label: t(row.label), value: translateValue && typeof row.value === 'string' ? t(row.value) : row.value,
    })),
    locale, danger: proposal.danger,
  }, { detailsAreComplete: signing || proposal.detailsAreComplete === true });
  const disclosure = spec.detailDisclosure;
  if (signing) return { ...spec, detailDisclosure: signingDisclosure({ input, t }) };
  return { ...spec, detailDisclosure: disclosure && { ...disclosure, label: t(disclosure.label) } };
}

function confirmationResource({ exchangeId, expiresAtMs, spec, uri, lang, t, remember, expired }: {
  exchangeId: string; expiresAtMs: number; spec: HumanConfirmSpec; uri: UIResourceUri; lang: string; t: Text; remember?: string; expired?: boolean;
}) {
  const action = (decision: Extract<ApprovalAnswer['answer'], { decision: unknown }>['decision'], label: string) => ({
    label, toolName: approvalTool, params: { [SURFACE_EXCHANGE_ID_PARAM]: exchangeId, decision },
  });
  return buildConfirmationSurface({
    // A card with Details grows its frame as it is opened, so every card starts at the same height.
    ...spec, uri, app, lang, preferredFrameSize: ['100%', '290px'], expiresAtMs,
    text: { working: t('Submitting…'), done: t('Response received.'), failedPrefix: t('Could not send your approval.'), expired: t(unavailable) },
    confirm: expired ? action('retry', t('Run again')) : action('confirm', spec.confirmLabel), cancel: action('cancel', t('Decline')),
    alternatives: remember ? [{ id: 'remember', ...action('remember', t(remember)) }] : undefined,
  });
}

const opaqueIds = /^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(, |$))+$/iu;

/** An ISO date and time reads in the app's language. The clock stays as written, with any offset beside it. */
function readableTime(value: string, lang: string) {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(?::00(?:\.0+)?)?(Z|[+-]\d\d:?\d\d)?$/u.exec(value);
  const at = match && new Date(`${match[1]}Z`);
  if (!match || !at || Number.isNaN(at.getTime())) return value;
  const text = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(at);
  if (!match[2]) return text;
  return `${text} (UTC${match[2] === 'Z' ? '' : match[2]})`;
}

/** What one reviewed action will run, in Jini's approval wording. Opaque ids stay under "View raw". */
/** What one reviewed action will run, in Jini's approval wording. Opaque ids stay under "Details". */
function actionRuns({ tool, target }: { tool: string; target: Record<string, unknown> }, lang: string, t: Text) {
  const spec = toolApprovalConfirmation({ descriptor: { id: tool }, input: target, locale: lang });
  const rows = spec.details.filter(({ label, value }) => !/etag$/iu.test(label) && !opaqueIds.test(String(value)));
  const shown = rows.map(({ label, value }) => {
    // An ISO time reads as date, time and offset.
    const text = readableTime(String(value), lang);
    return `${label}: ${text.length > 200 ? text.slice(0, 200) + '…' : text}`;
  });
  if (spec.details.length && !rows.length) shown.push(t('Identified only by an id. See Details.'));
  return [spec.title.replace(/[?？؟]$/u, ''), ...shown].join(' · ');
}

function selectionCard({ proposal, spec, exchangeId, uri, lang, t }: {
  proposal: ApprovalProposal; spec: HumanConfirmSpec; exchangeId: string; uri: UIResourceUri; lang: string; t: Text;
}) {
  const actions = proposal.batch?.actions;
  const baseParams = { [SURFACE_EXCHANGE_ID_PARAM]: exchangeId };
  const options = actions?.map((action, index) => {
    const { tool, target, reason, label } = reviewData(action);
    const runs = actionRuns({ tool, target }, lang, t);
    // The label and reason are the model's words, so what really runs is always shown beside them.
    return { value: 'action-' + index, label: [label ?? runs, reason].filter(Boolean).join(' — '), ...(label ? { description: runs } : {}) };
  });
  const resource = buildFormSurface({
    uri, title: spec.title, description: spec.description, details: spec.details, app, lang,
    preferredFrameSize: ['100%', actions ? '420px' : '390px'], toolName: approvalTool, baseParams,
    fields: options ? [{ kind: 'multi-enum', name: 'selected', label: t('Actions in this chat'),
      options: options.map(({ value, label, description }) => ({ value, label: description ? `${label} — ${description}` : label })),
      value: options.filter((_, index) => actions?.[index]?.recommended).map(({ value }) => value) }]
      : [{ kind: 'enum', name: 'browserAccess', label: t('Browser access'), required: true,
        value: proposal.browserAccessChoice?.value, options: browserAccessOptions.map(({ value, label }) => ({ value,
          label: t(label) + ' — ' + t(browserAccessDetail(value, proposal.descriptor.id, proposal.input)) })) }],
    submitLabel: actions ? t('Approve selected') : spec.confirmLabel,
    cancel: { label: t(actions ? 'Deny all' : 'Decline'), toolName: approvalTool, params: { ...baseParams, decision: 'cancel' } },
  });
  if (!actions || !options) return resource;
  const form: QuestionForm = {
    id: exchangeId, title: spec.title, description: spec.description, submitLabel: t('Approve selected'),
    questions: [{ id: 'selected', type: 'checkbox', label: t('Actions in this chat'), options, allowCustom: false,
      defaultValue: options.filter((_, index) => actions[index]?.recommended).map(({ value }) => value) }],
  };
  const raw = JSON.stringify(reviewData(actions.map(({ tool, target }) => ({ tool, target }))), null, 2);
  return { ...resource, resource: { ...resource.resource, _meta: { ...resource.resource._meta, [approvalFormMeta]: { mode: 'batch', form, raw } } } };
}

function selectionHandler(proposal: ApprovalProposal, scope: GrantScope, grants: Ports['grants']): Pending['selection'] {
  const batch = proposal.batch;
  if (batch) return (answer) => {
    const cancel = 'decision' in answer && answer.decision === 'cancel';
    if (!cancel && !('selected' in answer)) return;
    const indices = 'selected' in answer ? [...new Set(answer.selected.map((value) => Number(value.slice(7))))] : [];
    if (indices.some((index) => !batch.actions[index])) return;
    return () => {
      grants.record(scope, batch.actions.map(({ tool, target }, index) => [approvalKey(tool, target), indices.includes(index), batch.revisions?.[index]]));
      batch.accepted(indices);
    };
  };
  const choice = proposal.browserAccessChoice;
  if (choice) return (answer) => {
    if ('browserAccess' in answer) return () => choice.accepted(answer.browserAccess);
    if ('decision' in answer && answer.decision === 'confirm') return () => choice.accepted(choice.value);
  };
}

function recordDecision(answer: Awaited<ReturnType<typeof requireHumanConfirm>>, signal: AbortSignal, remember?: ApprovalProposal['remember']): Result {
  if (signal.aborted) return unavailable;
  if (!answer.confirmed) return answer.reason === 'declined' ? 'Approval declined.' : unavailable;
  if (answer.choice === 'remember') remember?.accepted();
  return 'Approval granted.';
}

function approvalRemember(proposal: ApprovalProposal, turn: ChatAgUiTurn, grants: Ports['grants']) {
  if (!proposal.rememberKey) return proposal.remember;
  return { label: 'Allow for this chat', accepted: () => {
    grants.record(turn, [['browser:' + proposal.rememberKey, true]]);
  } };
}

function hasDuplicateTargets(proposal: ApprovalProposal) {
  const targets = proposal.batch?.actions.map(({ tool, target }) => approvalKey(tool, target));
  return targets !== undefined && new Set(targets).size !== targets.length;
}

async function askApproval(input: Ask, ports: Ports): Promise<boolean> {
  const { turn, proposal } = input;
  const lifetime = AbortSignal.any([proposal.signal, turn.lifetime]);
  while (!lifetime.aborted && !turn.terminal) {
    const result = await requestDecision(input, ports);
    if (typeof result === 'boolean') return result;
    // A later Decline on the expired card replaces this reason.
    proposal.refused?.('expired');
    if (!await offerRetry(input, ports, lifetime, result)) break;
  }
  return false;
}

// Keep only the live call. A retry can request another review, never redeem the expired exchange.
async function offerRetry({ turn, proposal, record }: Ask, { pending, changed, t, locale }: Ports, lifetime: AbortSignal, notice: ApprovalNotice) {
  const retryMs = 300_000;
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(retryMs)]);
  if (signal.aborted || turn.terminal || awaiting(pending, turn.threadId)) return false;
  const lang = locale();
  const uri: UIResourceUri = `${approvalUriPrefix}${notice.cardId}`;
  const spec = cardSpec(proposal, lang, t);
  const title = spec.title + ' · ' + t('Approval expired.');
  const resource = confirmationResource({ spec: { ...spec, title }, uri, lang, t, expired: true,
    exchangeId: notice.cardId, expiresAtMs: Date.now() + retryMs });
  const closed = buildOutcomeSurface({ uri, title: spec.title, app, lang, state: 'partial', message: t('Approval expired.') });
  const stop = () => pending.get(notice.cardId)?.retry?.(false);
  try {
    record(notice.cardId, closed);
    return await new Promise<boolean>((resolve) => {
      signal.addEventListener('abort', stop, { once: true });
      pending.set(notice.cardId, { ...notice, title, signal, retry: resolve, refused: proposal.refused, canRemember: false });
      turn.approvalOpened(resource);
      changed();
    });
  } finally {
    signal.removeEventListener('abort', stop);
    pending.delete(notice.cardId);
    turn.approvalClosed(closed);
    changed();
  }
}

function answered(proposal: ApprovalProposal, accepted: boolean, declined = !accepted) {
  if (declined) proposal.refused?.('declined');
  return accepted;
}

async function requestDecision({ turn, proposal, record }: Ask, ports: Ports) {
  const { grants, pending } = ports;
  const { timeoutMs = approvalLifetimeMs } = proposal;
  const remember = approvalRemember(proposal, turn, grants);
  if (hasDuplicateTargets(proposal)) return false;
  const selection = selectionHandler(proposal, turn, grants);
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([proposal.signal, turn.lifetime, timeout]);
  const notice = approvalNotice(turn, signal, pending);
  if (!notice) return false;
  const known = grants.decision(turn, proposal);
  // A recorded false is the owner leaving this exact action unchecked.
  if (known !== undefined) return answered(proposal, known);
  const result = await confirmApproval({ turn, proposal, record, notice, signal, selection, remember, timeoutMs }, ports);
  if (result === 'expired' || (result === unavailable && timeout.aborted)) return notice;
  return answered(proposal, result === 'Approval granted.', result === 'Approval declined.');
}

async function confirmApproval({ turn, proposal, record, notice, signal, selection, remember, timeoutMs }: Ask & {
  notice: ApprovalNotice; signal: AbortSignal; selection: Pending['selection']; remember: ApprovalProposal['remember']; timeoutMs: number;
}, { t, locale, changed, surfaceExchanges, pending }: Ports) {
  const uri: UIResourceUri = `${approvalUriPrefix}${notice.cardId}`;
  const lang = locale();
  const spec = cardSpec(proposal, lang, t);
  const outcome = (message: Result) => buildOutcomeSurface({
    uri, title: spec.title, state: message === 'Approval granted.' ? 'success' : 'partial',
    message: t(message), app, lang, preferredFrameSize: ['100%', '112px'],
  });
  let exchangeId = '';
  let result: Result = unavailable;
  try {
    const answer = await requireHumanConfirm({
      ctx: { executionId: randomUUID(), principal: { id: turn.threadId, roles: ['owner'] }, run: { id: turn.runId }, signal, input: {} },
      surfaces: { surfaceExchanges },
      spec: { ...spec, toolId: approvalTool, alternatives: remember ? [{ choice: 'remember', id: 'remember', label: remember.label }] : [] },
      requireDeleteGrant: async () => {},
      render: ({ exchange }) => {
        exchangeId = exchange.id;
        if (selection) return selectionCard({ proposal, spec, exchangeId, uri, lang, t });
        return confirmationResource({ exchangeId, expiresAtMs: Math.min(exchange.expiresAtMs(), Date.now() + timeoutMs),
          spec, uri, lang, t, remember: remember?.label });
      },
    }, { emitSurface: async ({ payload }) => {
      signal.throwIfAborted();
      if (awaiting(pending, turn.threadId)) throw approvalWaiting();
      // A restart keeps the card's place in history but cannot revive the held-open call.
      record(notice.cardId, outcome(unavailable));
      pending.set(exchangeId, { ...notice, runId: () => turn.daemonRunId ?? turn.runId, signal, canRemember: Boolean(remember), title: spec.title, selection });
      turn.approvalOpened(payload['resource']);
      changed();
    } });
    if (!answer.confirmed && answer.reason === 'expired') return 'expired' as const;
    result = recordDecision(answer, signal, remember);
  } finally {
    if (pending.delete(exchangeId)) {
      try {
        const resource = outcome(result);
        record(notice.cardId, resource);
        turn.approvalClosed(resource);
      } finally { changed(); }
    }
  }
  return result;
}

function deliverDecision({ conversationId, answer }: ApprovalAnswer, { pending, surfaceExchanges, t }: Ports) {
  const exchangeId = answer[SURFACE_EXCHANGE_ID_PARAM];
  const entry = pending.get(exchangeId);
  if (entry?.conversationId !== conversationId || entry.signal.aborted) throw new Error(t(unavailable));
  if (entry.retry) return retryDecision(entry, answer, t);
  const cancel = 'decision' in answer && answer.decision === 'cancel';
  const selected = entry.selection?.(answer);
  if (!matchesDecisionKind({ answer, entry, cancel, selected })) {
    throw new Error(t(unavailable));
  }
  const params = deliveryParams({ answer, entry, t, cancel, selected });
  const delivered = surfaceExchanges.deliver({ exchangeId, principalId: conversationId, params }, { toolId: approvalTool, channel: 'mcp-ui' });
  if (!delivered.ok) throw new Error(t(unavailable));
  selected?.();
  return { delivered: true };
}

function retryDecision(entry: Pending, answer: ApprovalAnswer['answer'], t: Text) {
  if (!entry.retry || !('decision' in answer) || !['retry', 'cancel'].includes(answer.decision)) throw new Error(t(unavailable));
  if (answer.decision === 'cancel') entry.refused?.('declined');
  entry.retry(answer.decision === 'retry');
  delete entry.retry;
  return { delivered: true };
}

function matchesDecisionKind({ answer, entry, cancel, selected }: {
  answer: ApprovalAnswer['answer']; entry: Pending; cancel: boolean; selected?: () => void;
}) {
  if ('decision' in answer && answer.decision === 'retry') return false;
  if (entry.selection) return Boolean(selected) || cancel;
  return Boolean(entry.choice) !== ('decision' in answer) && !('selected' in answer) && !('browserAccess' in answer);
}

function deliveryParams({ answer, entry, t, cancel, selected }: {
  answer: ApprovalAnswer['answer']; entry: Pending; t: Text; cancel: boolean; selected?: () => void;
}) {
  const emptyBatch = 'selected' in answer && answer.selected.length === 0;
  if (cancel || emptyBatch) return { decision: 'cancel' };
  if (selected) return { decision: 'confirm' };
  return decisionParams(answer, entry, t);
}

function decisionParams(answer: ApprovalAnswer['answer'], entry: Pending, t: Text) {
  if (!('decision' in answer) || answer.decision !== 'remember') return answer;
  if (!entry.canRemember) throw new Error(t(unavailable));
  return { decision: 'confirm', choice: 'remember' };
}

// One card at a time in a chat. Other chats have their own.
function awaiting(pending: Ports['pending'], conversationId: string) {
  return [...pending.values()].some((entry) => entry.conversationId === conversationId);
}

function choiceNotice(turn: ChatAgUiTurn, signal: AbortSignal, pending: Ports['pending']) {
  if (signal.aborted || turn.terminal || turn.owner !== 'app' || !turn.messageId || awaiting(pending, turn.threadId)) return;
  return { conversationId: turn.threadId, messageId: turn.messageId, cardId: randomUUID() };
}

function approvalNotice(turn: ChatAgUiTurn, signal: AbortSignal, pending: Ports['pending']) {
  if (!signal.aborted && awaiting(pending, turn.threadId)) throw approvalWaiting();
  return choiceNotice(turn, signal, pending);
}

function submittedChoice(answer: Awaited<ReturnType<typeof askChoice>>, options: boolean, signal: AbortSignal) {
  if (signal.aborted || answer.submitted !== true) return;
  if (options) return typeof answer.choice === 'string' ? { choice: answer.choice } : undefined;
  return typeof answer.freeText === 'string' ? { text: answer.freeText } : undefined;
}

async function choose({ turn, proposal, record }: Choose, { t, locale, changed, surfaceExchanges, pending }: Ports) {
  const signal = AbortSignal.any([proposal.signal, turn.lifetime, AbortSignal.timeout(approvalLifetimeMs)]);
  const notice = choiceNotice(turn, signal, pending);
  if (!notice) return;
  const uri: UIResourceUri = `${approvalUriPrefix}${notice.cardId}`;
  const title = t(proposal.title);
  const lang = locale();
  const outcome = (submitted: boolean) => buildOutcomeSurface({ uri, title, app, lang,
    state: submitted ? 'success' : 'partial', message: t(submitted ? 'Response received.' : 'No answer was submitted.') });
  const options = proposal.options?.map(({ label, value }) => ({ label: t(label), value }));
  const binding = { toolId: approvalTool, principalId: turn.threadId };
  const exchange = surfaceExchanges.open({ binding, emit: async ({ payload }) => {
    signal.throwIfAborted();
    if (awaiting(pending, turn.threadId)) throw new Error(t('Another approval is waiting in chat.'));
    record(notice.cardId, outcome(false));
    pending.set(exchange.id, { ...notice, signal, canRemember: false, choice: true, title });
    turn.approvalOpened(payload['resource']);
    changed();
  } });
  let submitted = false;
  try {
    const answered = await askChoice({ exchange, ...binding, signal,
      question: { title, ...(options && { singleSelect: { label: title, options } }) },
      messages: { submitted: '', typed: '', cancelled: '', abandoned: '', expired: '', forgedAnswer: '', noAnswer: '', pending: '' },
      presentation: { render: ({ baseParams }) => buildFormSurface({
        uri, title, description: proposal.prompt, app, lang, preferredFrameSize: ['100%', '290px'],
        toolName: approvalTool, baseParams, submitLabel: t('Continue'),
        fields: options ? [{ kind: 'enum', name: 'choice', label: t('Choose an option'), presentation: 'radio', required: true, options }]
          : [{ kind: 'string', name: SURFACE_TYPED_ANSWER_PARAM, label: t('Value'), required: true }],
        cancel: { label: t('Cancel'), toolName: approvalTool, params: { ...baseParams, [SURFACE_DISMISSED_PARAM]: true } },
      }) },
    });
    const answer = submittedChoice(answered, Boolean(options), signal);
    submitted = Boolean(answer);
    return answer;
  } finally {
    if (pending.delete(exchange.id)) {
      try {
        const resource = outcome(submitted);
        record(notice.cardId, resource);
        turn.approvalClosed(resource);
      } finally { changed(); }
    }
  }
}

export function createChatApprovalCards({ changed = () => {}, locale = () => 'en', t = (key) => key }: {
  changed?: () => void; locale?: () => string; t?: Text;
} = {}) {
  const surfaceExchanges = createSurfaceExchangeStore({
    clock: createSystemClock(), scheduler: createTimeoutScheduler({}),
    idGenerator: { newId: randomUUID }, defaultChannel: 'mcp-ui',
  }, { idleTtlMs: approvalLifetimeMs, maxLifetimeMs: approvalLifetimeMs });
  const pending = new Map<string, Pending>();
  const ports = { grants: chatApprovalGrants(), pending, surfaceExchanges, changed, locale, t };
  const pendingSummaries = () => [...pending.values()].filter((entry) => !entry.signal.aborted)
    .map(({ conversationId, messageId, cardId, title, retry }) => ({ conversationId, messageId, cardId, title, ...(retry ? { expired: true } : {}) }));
  return {
    ask: (input: Ask) => askApproval(input, ports),
    choose: (input: Choose) => choose(input, ports),
    pending: (conversationId?: string): ApprovalNotice | undefined => {
      const found = pendingSummaries().find((entry) => !conversationId || entry.conversationId === conversationId);
      if (!found) return;
      const { title: _title, ...notice } = found;
      return notice;
    },
    pendingForRun: (runId: string) => {
      for (const [exchangeId, entry] of pending) {
        if (entry.runId?.() === runId && !entry.signal.aborted) {
          return { conversationId: entry.conversationId, messageId: entry.messageId, cardId: entry.cardId, [SURFACE_EXCHANGE_ID_PARAM]: exchangeId };
        }
      }
    },
    pendingSummaries,
    answer: (input: ApprovalAnswer) => deliverDecision(input, ports),
    answerForRun: (input: ApprovalAnswer, runId: string) => {
      const entry = pending.get(input.answer[SURFACE_EXCHANGE_ID_PARAM]);
      if (!runId || entry?.runId?.() !== runId || ('decision' in input.answer && input.answer.decision === 'remember')) {
        throw new Error(t(unavailable));
      }
      return deliverDecision(input, ports);
    },
  };
}
export type ChatApprovalCards = ReturnType<typeof createChatApprovalCards>;
