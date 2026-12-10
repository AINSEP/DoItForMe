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
import { approvalTool, approvalUriPrefix, type ApprovalAnswer, type ApprovalNotice, type ApprovalProposal } from '@difm/contracts';
import { redactData, type ChatChoice } from '@difm/contracts';
import type { ChatAgUiTurn as Turn } from './chat-ag-ui-turn.ts';
type ChatAgUiTurn = Pick<Turn, 'approvalOpened' | 'messageId' | 'approvalClosed' | 'terminal' | 'lifetime' | 'owner' | 'threadId' | 'runId'>;

type Result = 'Approval granted.' | 'Approval declined.' | 'This approval is no longer available.';
const unavailable: Result = 'This approval is no longer available.';
const app = { appName: 'DoItForMe', appVersion: '1' };
type RecordOutcome = (cardId: string, resource: UIResource) => void;

type Text = (key: string, vars?: Record<string, string>) => string;
type Pending = ApprovalNotice & { signal: AbortSignal; canRemember: boolean; title: string; choice?: true };
type Store = ReturnType<typeof createSurfaceExchangeStore>;
type Ports = { changed: () => void; locale: () => string; t: Text; surfaceExchanges: Store; pending: Map<string, Pending> };
type Ask = { turn: ChatAgUiTurn; proposal: ApprovalProposal; record: RecordOutcome };
type Choose = { turn: ChatAgUiTurn; proposal: ChatChoice; record: RecordOutcome };

function reviewData<T>(value: T): T {
  const safe = JSON.stringify(redactData(value));
  // Keep directional controls visible in an approval, including ones supplied by an external tool.
  return JSON.parse(safe.replace(/[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,
    (character) => `\\\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`));
}

function cardSpec(proposal: ApprovalProposal, locale: string, t: Text) {
  const { descriptor, input, details } = reviewData({ descriptor: proposal.descriptor, input: proposal.input, details: proposal.details });
  const metadata = descriptor.metadata;
  const spec = toolApprovalConfirmation({
    descriptor: { ...descriptor, metadata: metadata && { ...metadata, title: metadata.title && t(metadata.title),
      summary: metadata.summary && t(metadata.summary), actionVerb: metadata.actionVerb && t(metadata.actionVerb) } },
    input,
    details: details?.map(({ translateValue, ...row }) => ({
      ...row, label: t(row.label), value: translateValue && typeof row.value === 'string' ? t(row.value) : row.value,
    })),
    locale, danger: proposal.danger,
  });
  const disclosure = spec.detailDisclosure;
  return { ...spec, detailDisclosure: disclosure && { ...disclosure, label: t(disclosure.label) } };
}

function confirmationResource({ exchangeId, expiresAtMs, spec, uri, lang, t, remember }: {
  exchangeId: string; expiresAtMs: number; spec: HumanConfirmSpec; uri: UIResourceUri; lang: string; t: Text; remember?: string;
}) {
  const action = (decision: Extract<ApprovalAnswer['answer'], { decision: unknown }>['decision'], label: string) => ({
    label, toolName: approvalTool, params: { [SURFACE_EXCHANGE_ID_PARAM]: exchangeId, decision },
  });
  return buildConfirmationSurface({
    ...spec, uri, app, lang, preferredFrameSize: ['100%', '290px'], expiresAtMs,
    text: { working: t('Submitting…'), done: t('Response received.'), failedPrefix: t('Could not send your approval.'), expired: t(unavailable) },
    confirm: action('confirm', spec.confirmLabel), cancel: action('cancel', t('Decline')),
    alternatives: remember ? [{ id: 'remember', ...action('remember', t(remember)) }] : undefined,
  });
}

function recordDecision(answer: Awaited<ReturnType<typeof requireHumanConfirm>>, signal: AbortSignal, remember?: ApprovalProposal['remember']): Result {
  if (signal.aborted) return unavailable;
  if (!answer.confirmed) return answer.reason === 'declined' ? 'Approval declined.' : unavailable;
  if (answer.choice === 'remember') remember?.accepted();
  return 'Approval granted.';
}

async function askApproval({ turn, proposal, record }: Ask, { t, locale, changed, surfaceExchanges, pending }: Ports) {
  const { timeoutMs = 90_000, remember } = proposal;
  const signal = AbortSignal.any([proposal.signal, turn.lifetime, AbortSignal.timeout(timeoutMs)]);
  if (signal.aborted || turn.terminal || turn.owner !== 'app' || !turn.messageId || pending.size) return false;
  const notice = { conversationId: turn.threadId, messageId: turn.messageId, cardId: randomUUID() };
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
        return confirmationResource({ exchangeId, expiresAtMs: Math.min(exchange.expiresAtMs(), Date.now() + timeoutMs),
          spec, uri, lang, t, remember: remember?.label });
      },
    }, { emitSurface: async ({ payload }) => {
      signal.throwIfAborted();
      if (pending.size) throw new Error(t('Another approval is waiting in chat.'));
      // A restart keeps the card's place in history but cannot revive the held-open call.
      record(notice.cardId, outcome(unavailable));
      pending.set(exchangeId, { ...notice, signal, canRemember: Boolean(remember), title: spec.title });
      turn.approvalOpened(payload['resource']);
      changed();
    } });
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
  return result === 'Approval granted.';
}

function deliverDecision({ conversationId, answer }: ApprovalAnswer, { pending, surfaceExchanges, t }: Ports) {
  const exchangeId = answer[SURFACE_EXCHANGE_ID_PARAM];
  const entry = pending.get(exchangeId);
  if (entry?.conversationId !== conversationId || entry.signal.aborted) throw new Error(t(unavailable));
  if (Boolean(entry.choice) === ('decision' in answer)) throw new Error(t(unavailable));
  const params = decisionParams(answer, entry, t);
  const delivered = surfaceExchanges.deliver({ exchangeId, principalId: conversationId, params }, { toolId: approvalTool, channel: 'mcp-ui' });
  if (!delivered.ok) throw new Error(t(unavailable));
  return { delivered: true };
}

function decisionParams(answer: ApprovalAnswer['answer'], entry: Pending, t: Text) {
  if (!('decision' in answer) || answer.decision !== 'remember') return answer;
  if (!entry.canRemember) throw new Error(t(unavailable));
  return { decision: 'confirm', choice: 'remember' };
}

function choiceNotice(turn: ChatAgUiTurn, signal: AbortSignal, pending: Ports['pending']) {
  if (signal.aborted || turn.terminal || turn.owner !== 'app' || !turn.messageId || pending.size) return;
  return { conversationId: turn.threadId, messageId: turn.messageId, cardId: randomUUID() };
}

function submittedChoice(answer: Awaited<ReturnType<typeof askChoice>>, options: boolean, signal: AbortSignal) {
  if (signal.aborted || answer.submitted !== true) return;
  if (options) return typeof answer.choice === 'string' ? { choice: answer.choice } : undefined;
  return typeof answer.freeText === 'string' ? { text: answer.freeText } : undefined;
}

async function choose({ turn, proposal, record }: Choose, { t, locale, changed, surfaceExchanges, pending }: Ports) {
  const signal = AbortSignal.any([proposal.signal, turn.lifetime, AbortSignal.timeout(90_000)]);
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
    if (pending.size) throw new Error(t('Another approval is waiting in chat.'));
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
  }, { idleTtlMs: 90_000, maxLifetimeMs: 90_000 });
  const pending = new Map<string, Pending>();
  const ports = { pending, surfaceExchanges, changed, locale, t };
  const pendingNotice = () => {
    const entry = pending.values().next().value;
    if (entry && !entry.signal.aborted) return { conversationId: entry.conversationId, messageId: entry.messageId, cardId: entry.cardId, title: entry.title };
  };
  return {
    ask: (input: Ask) => askApproval(input, ports),
    choose: (input: Choose) => choose(input, ports),
    pending: (): ApprovalNotice | undefined => {
      const notice = pendingNotice();
      if (notice) return { conversationId: notice.conversationId, messageId: notice.messageId, cardId: notice.cardId };
    },
    pendingSummary: pendingNotice,
    answer: (input: ApprovalAnswer) => deliverDecision(input, ports),
  };
}
export type ChatApprovalCards = ReturnType<typeof createChatApprovalCards>;
