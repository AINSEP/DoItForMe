import { randomUUID } from 'node:crypto';
import { SURFACE_DISMISSED_PARAM, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';
import type { SurfaceCardSecretForm, SurfaceCardSecretRun } from '@jini-ai/core/contracts/cards';
import { createTimeoutScheduler } from '@jini-ai/daemon/scheduler';
import { askThenReport, createSurfaceExchangeStore } from '@jini-ai/daemon/surface-exchanges';
import { createSystemClock } from '@jini-ai/platform/system';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { defineSecretCardTool } from '@jini-ai/ui/mcp-ui/secret-card';
import { type secretAnswer } from '@difm/contracts';
import type { z } from 'zod';

export const credentialSaveId = 'credential_save';
export const credentialPrincipalId = 'desktop-operator';

type CardRequest = {
  form: SurfaceCardSecretForm;
  save: (input: { value: string; fields: Record<string, string>; signal: AbortSignal }) => Promise<string>;
};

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

function bindCard({ request, surfaceExchanges, report }: {
  request: CardRequest; surfaceExchanges: ReturnType<typeof createSurfaceExchangeStore>; report?: ToolExecutionOptions['onApprovalStateChange'];
}) {
  const { form, save } = request;
  let status: 'pending' | ReturnType<typeof settledStatus> = 'pending';
  const card = defineSecretCardTool({
    toolId: credentialSaveId, prepare: async () => ({}), form: () => form,
    save: ({ values, signal }) => {
      report?.({ pending: false, decision: 'approved' });
      const { token, ...fields } = values;
      return save({ value: String(token), fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, String(value ?? '')])), signal });
    },
    result: ({ run }) => {
      recordCardDecision(run.status, report);
      status = settledStatus(run.status);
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

function openCard({ request, context, options, surfaceExchanges }: {
  request: CardRequest; context: ToolExecutionContext; options?: ToolExecutionOptions;
  surfaceExchanges: ReturnType<typeof createSurfaceExchangeStore>;
}) {
  const onApproval = options?.onApprovalStateChange;
  const card = bindCard({ request, surfaceExchanges, report: onApproval });
  const emit = options?.emitSurface;
  if (!emit) return card.run(context, {});
  return card.run(context, { emitSurface: async (emission) => {
    const resource = parseUIResource({ value: emission.payload['resource'] });
    const id = resource?.resource.uri.split('/').at(-1);
    if (!resource || !id) throw new Error('Invalid credential card resource.');
    const projection = card.projection({ id });
    if (projection.status === 'pending') onApproval?.({ pending: true });
    await emit({ ...emission, payload: { resource: { ...resource, difmSecretCard: projection } } });
  } }).catch((error: unknown) => {
    onApproval?.({ pending: false, decision: context.signal.aborted ? 'abandoned' : undefined });
    throw error;
  });
}

export function createSecretCards() {
  const surfaceExchanges = createSurfaceExchangeStore({
    clock: createSystemClock(), scheduler: createTimeoutScheduler({}), idGenerator: { newId: randomUUID }, defaultChannel: 'mcp-ui',
  });
  return {
    ask: (input: Omit<Parameters<typeof openCard>[0], 'surfaceExchanges'>) => openCard({ ...input, surfaceExchanges }),
    answer: ({ id, value, fields }: z.infer<typeof secretAnswer>) => {
      const result = surfaceExchanges.deliver({
        exchangeId: id, principalId: credentialPrincipalId,
        params: value === null ? { [SURFACE_DISMISSED_PARAM]: true } : { ...fields, token: value, [SURFACE_DISMISSED_PARAM]: false },
      }, { toolId: credentialSaveId, channel: 'mcp-ui' });
      if (!result.ok) throw new Error('Credential card has closed.');
    },
  };
}

export type SecretCards = ReturnType<typeof createSecretCards>;
