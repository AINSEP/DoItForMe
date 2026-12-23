import { randomUUID } from 'node:crypto';
import { SURFACE_DISMISSED_PARAM, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';
import type { SurfaceCardSecretRun } from '@jini-ai/core/contracts/cards';
import { createTimeoutScheduler } from '@jini-ai/daemon/scheduler';
import { askThenReport, createSurfaceExchangeStore } from '@jini-ai/daemon/surface-exchanges';
import { createSystemClock } from '@jini-ai/platform/system';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { defineSecretCardTool } from '@jini-ai/ui/mcp-ui/secret-card';
import type { VaultDiagnostics, secretAnswer } from '@difm/contracts';
import type { z } from 'zod';
import { closedCardMessage, createLateCards, type CardRequest } from './secret-card-late.ts';
import { guardedCardOutcomes, memoryCardOutcomes, type CardOutcome, type CardOutcomes } from './secret-card-outcomes.ts';

export const credentialSaveId = 'credential_save';
export const credentialPrincipalId = 'desktop-operator';

const app = { appName: 'DoItForMe', appVersion: '1' };
export const tokenField = { kind: 'string', name: 'token', label: 'API key', secret: true, required: true } as const;
export const secretCardApp = app;

function recordCardDecision(status: SurfaceCardSecretRun<string>['status'], report: ToolExecutionOptions['onApprovalStateChange']) {
  if (!report) return;
  if (status === 'cancelled') report({ pending: false, decision: 'declined' });
  if (status === 'expired' || status === 'abandoned') report({ pending: false, decision: status });
  if (status === 'blank') report({ pending: false });
}

const expiredMessage = 'This credential request expired or was stopped. Nothing was saved; ask the assistant to show it again.';

/** A card that ran out of time, or whose call ended, is told apart from one the person cancelled. */
function settledStatus(run: SurfaceCardSecretRun<string>['status']) {
  if (run === 'saved') return 'saved';
  if (run === 'failed' || run === 'blank') return 'failed';
  return run === 'expired' || run === 'abandoned' ? 'expired' : 'closed';
}

function bindCard({ request, surfaceExchanges, report, settled, saveFailed }: {
  request: CardRequest; surfaceExchanges: ReturnType<typeof createSurfaceExchangeStore>; report?: ToolExecutionOptions['onApprovalStateChange'];
  settled: (status: SurfaceCardSecretRun<string>['status']) => void;
  saveFailed: () => void;
}) {
  const { form, save } = request;
  let status: 'pending' | ReturnType<typeof settledStatus> = 'pending';
  const card = defineSecretCardTool({
    toolId: credentialSaveId, prepare: async () => ({}), form: () => form,
    save: ({ values, signal }) => {
      report?.({ pending: false, decision: 'approved' });
      const { token, ...fields } = values;
      return save({ value: String(token), fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, String(value ?? '')])), signal })
        .catch((error: unknown) => { saveFailed(); throw error; });
    },
    result: ({ run }) => {
      recordCardDecision(run.status, report);
      status = settledStatus(run.status);
      settled(run.status);
      return run.status === 'saved' ? { credentialId: run.saved } : { status };
    },
    outcome: () => ({ app, title: form.title, state: status === 'failed' ? 'failure' : 'success',
      message: status === 'saved' ? 'Credential saved.' : status === 'failed' ? 'Could not save the credential.'
        : status === 'expired' ? expiredMessage : 'Credential request closed.' }),
  }, { uriHost: 'difm' });
  return {
    run: card.handler({ surfaceExchanges, askThenReport }),
    projection: ({ id }: { id: string }) => status === 'pending'
      ? { id, status, title: form.title, description: form.description ?? '', submitLabel: form.submitLabel,
        fields: form.fields.map(({ name, label, hint, required, secret }) => ({ name, label, hint, required, masked: secret === true })) }
      : { id, status, title: form.title },
  };
}

type Surfaces = {
  surfaceExchanges: ReturnType<typeof createSurfaceExchangeStore>;
  late: ReturnType<typeof createLateCards>;
  outcomes: CardOutcomes;
  // Cards whose call is still waiting, and whether each was already answered.
  open: Map<string, { submitted: boolean }>;
};

/** The run results that mean the person answered; `expired` and `abandoned` mean nobody did. */
const answeredOutcome: Partial<Record<SurfaceCardSecretRun<string>['status'], CardOutcome>> = {
  saved: 'saved', cancelled: 'closed', failed: 'failed', blank: 'failed',
};

/** One card's life while its call waits. A card the run abandons before any answer moves to `late`. */
function trackCard({ request, context, surfaces }: { request: CardRequest; context: ToolExecutionContext; surfaces: Surfaces }) {
  let id: string | undefined;
  let kept = false;
  let failed = false;
  return {
    kept: () => kept,
    saveFailed: () => { failed = true; },
    shown(cardId: string) {
      id = cardId;
      if (!surfaces.open.has(id)) surfaces.open.set(id, { submitted: false });
    },
    settled(run: SurfaceCardSecretRun<string>['status']) {
      if (!id) return;
      // A save that fails after the run stopped comes back as `abandoned`, not `failed`.
      const outcome = failed ? 'failed' : answeredOutcome[run];
      if (outcome) {
        surfaces.outcomes.write(id, outcome);
        return;
      }
      // Only the desktop operator can answer, and only a card nobody has answered may be answered later.
      kept = run === 'abandoned' && context.signal.aborted && context.principal.id === credentialPrincipalId
        && surfaces.open.get(id)?.submitted === false;
      if (kept) surfaces.late.keep(id, request);
    },
    done() {
      if (id) surfaces.open.delete(id);
    },
  };
}

async function openCard({ request, context, options, surfaces }: {
  request: CardRequest; context: ToolExecutionContext; options?: ToolExecutionOptions; surfaces: Surfaces;
}) {
  const onApproval = options?.onApprovalStateChange;
  const tracked = trackCard({ request, context, surfaces });
  const card = bindCard({ request, surfaceExchanges: surfaces.surfaceExchanges, report: onApproval, settled: tracked.settled, saveFailed: tracked.saveFailed });
  const emit = options?.emitSurface;
  if (!emit) return card.run(context, {});
  try {
    return await card.run(context, { emitSurface: async (emission) => {
      // A kept card stays fillable in chat, so it must not be replaced by an "expired" one.
      if (tracked.kept()) return;
      const resource = parseUIResource({ value: emission.payload['resource'] });
      const id = resource?.resource.uri.split('/').at(-1);
      if (!resource || !id) throw new Error('Invalid credential card resource.');
      const projection = card.projection({ id });
      if (projection.status === 'pending') {
        tracked.shown(id);
        onApproval?.({ pending: true });
      }
      await emit({ ...emission, payload: { resource: { ...resource, difmSecretCard: projection } } });
    } });
  } catch (error) {
    onApproval?.({ pending: false, decision: context.signal.aborted ? 'abandoned' : undefined });
    throw error;
  } finally { tracked.done(); }
}

export function createSecretCards({ outcomes = memoryCardOutcomes(), now = Date.now, report = () => {} }: {
  outcomes?: CardOutcomes; now?: () => number; report?: VaultDiagnostics;
} = {}) {
  const surfaceExchanges = createSurfaceExchangeStore({
    clock: createSystemClock(), scheduler: createTimeoutScheduler({}), idGenerator: { newId: randomUUID }, defaultChannel: 'mcp-ui',
  });
  const guarded = guardedCardOutcomes({ outcomes, report });
  const surfaces: Surfaces = { surfaceExchanges, outcomes: guarded, late: createLateCards({ outcomes: guarded, now, report }), open: new Map() };
  return {
    ask: (input: Omit<Parameters<typeof openCard>[0], 'surfaces'>) => openCard({ ...input, surfaces }),
    status: ({ id }: { id: string }) => ({ status: surfaces.open.has(id) ? 'pending' as const : surfaces.late.status(id) }),
    answer: async (input: z.infer<typeof secretAnswer>) => {
      const card = surfaces.open.get(input.id);
      if (!card) return surfaces.late.answer(input);
      if (card.submitted) throw new Error(closedCardMessage);
      const { id, value, fields } = input;
      const result = surfaceExchanges.deliver({
        exchangeId: id, principalId: credentialPrincipalId,
        params: value === null ? { [SURFACE_DISMISSED_PARAM]: true } : { ...fields, token: value, [SURFACE_DISMISSED_PARAM]: false },
      }, { toolId: credentialSaveId, channel: 'mcp-ui' });
      // The run can end the exchange just before this answer arrives.
      if (!result.ok) return surfaces.late.answer(input);
      card.submitted = true;
    },
  };
}

export type SecretCards = ReturnType<typeof createSecretCards>;
