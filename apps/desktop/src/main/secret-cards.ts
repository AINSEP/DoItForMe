import { randomUUID } from 'node:crypto';
import { SURFACE_DISMISSED_PARAM, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';
import type { SurfaceCardSecretForm } from '@jini-ai/core/contracts/cards';
import { createTimeoutScheduler } from '@jini-ai/daemon/scheduler';
import { askThenReport, createSurfaceExchangeStore } from '@jini-ai/daemon/surface-exchanges';
import { createSystemClock } from '@jini-ai/platform/system';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { defineSecretCardTool } from '@jini-ai/ui/mcp-ui/secret-card';
import { type secretAnswer } from '../contracts/secrets.ts';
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

function bindCard({ request, surfaceExchanges }: { request: CardRequest; surfaceExchanges: ReturnType<typeof createSurfaceExchangeStore> }) {
  const { form, save } = request;
  let status: 'pending' | 'saved' | 'closed' | 'failed' = 'pending';
  const card = defineSecretCardTool({
    toolId: credentialSaveId, prepare: async () => ({}), form: () => form,
    save: ({ values, signal }) => {
      const { token, ...fields } = values;
      return save({ value: String(token), fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, String(value ?? '')])), signal });
    },
    result: ({ run }) => {
      status = run.status === 'saved' ? 'saved' : 'closed';
      if (run.status === 'failed' || run.status === 'blank') status = 'failed';
      return run.status === 'saved' ? { credentialId: run.saved } : { status };
    },
    outcome: () => ({ app, title: form.title, state: status === 'failed' ? 'failure' : 'success',
      message: status === 'saved' ? 'Credential saved.' : status === 'failed' ? 'Could not save the credential.' : 'Credential request closed.' }),
  }, { uriHost: 'difm' });
  return {
    run: card.handler({ surfaceExchanges, askThenReport }),
    projection: ({ id }: { id: string }) => status === 'pending'
      ? { id, status, title: form.title, description: form.description ?? '',
        fields: form.fields.map(({ name, label, hint, required, secret }) => ({ name, label, hint, required, secret: secret === true })) }
      : { id, status, title: form.title },
  };
}

function openCard({ request, context, options, surfaceExchanges }: {
  request: CardRequest; context: ToolExecutionContext; options?: ToolExecutionOptions;
  surfaceExchanges: ReturnType<typeof createSurfaceExchangeStore>;
}) {
  const card = bindCard({ request, surfaceExchanges });
  const emit = options?.emitSurface;
  return card.run(context, !emit ? {} : { emitSurface: async (emission) => {
    const resource = parseUIResource({ value: emission.payload['resource'] });
    const id = resource?.resource.uri.split('/').at(-1);
    if (!resource || !id) throw new Error('Invalid credential card resource.');
    await emit({ ...emission, payload: { resource: { ...resource, difmSecretCard: card.projection({ id }) } } });
  } });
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
