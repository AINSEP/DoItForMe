import { randomUUID } from 'node:crypto';
import { SURFACE_EXCHANGE_ID_PARAM, ToolInputError, type SurfaceEmitter, type ToolRegistration } from '@jini-ai/core';
import type { SurfaceField } from '@jini-ai/core/contracts/cards';
import type { UIResourceUri } from '@jini-ai/protocol/mcp-ui';
import { createTimeoutScheduler } from '@jini-ai/daemon/scheduler';
import { createSurfaceExchangeStore } from '@jini-ai/daemon/surface-exchanges';
import { createSystemClock } from '@jini-ai/platform/system';
import { addCustomAnswerFields, createAskChoiceAnswerTicketStore, createAskChoiceTool, customAnswerExchanges, mergeCustomAnswer,
  type AskChoiceForm, type CustomAnswerCall } from '@jini-ai/mcp/tools/ask-choice';
import { buildFormSurface, buildOutcomeSurface } from '@jini-ai/ui/mcp-ui/surfaces';
import { askChoiceToolId, choiceAnswer, choiceUriPrefix, redactSecrets, type ChoiceAnswer } from '@difm/contracts';

const copy = { choiceLabel: 'Something else', answerLabel: 'Your answer', answerPlaceholder: 'Type your answer', withPicksNote: 'The user also wrote an answer.' };
const messages = { pending: 'Waiting for the user.', forgedAnswer: 'Only the user can answer the choice card.',
  submitted: 'The user chose from the offered options.', typed: 'The user typed their own answer.',
  noAnswer: 'No valid answer was received. Do not act on the question.', cancelled: 'The user canceled. Do not act on the question.',
  expired: 'The question expired. Do not act on the question.', abandoned: 'The question was closed. Do not act on the question.' };
const app = { appName: 'DoItForMe', appVersion: '1' };
const unavailable = () => new Error('This choice is no longer available.');

type ChoiceScope = { libraryChatId?: string; approveInChat?: unknown; liveDocument?: unknown; scheduled?: boolean; channelMessage?: boolean; phone?: unknown };
export function canAskDesktopChoice(scope: ChoiceScope | null): boolean {
  return Boolean(scope?.libraryChatId && scope.approveInChat && scope.liveDocument && !scope.scheduled && !scope.channelMessage && !scope.phone);
}

const choiceTicketTtlMs = 5 * 60_000;

function renderChoiceForm({ toolName, question, baseParams }: AskChoiceForm, cancelParams?: Record<string, unknown>) {
  const fields: SurfaceField[] = [];
  if (question.singleSelect) {
    const { value, ...field } = question.singleSelect;
    fields.push({ ...field, name: 'choice', kind: 'enum', value: value?.[0], presentation: 'radio', required: true });
  }
  if (question.multiSelect) fields.push({ ...question.multiSelect, name: 'selections', kind: 'multi-enum', required: !question.singleSelect });
  return buildFormSurface({ uri: `${choiceUriPrefix}${baseParams[SURFACE_EXCHANGE_ID_PARAM]}`, app,
    title: question.title, description: question.description, submitLabel: question.submitLabel ?? 'Send answer',
    fields: addCustomAnswerFields({ fields, copy }), toolName, baseParams,
    cancel: { label: 'Cancel', toolName, params: cancelParams } });
}

async function runChoice({ tool, principalId, input, signal, emitSurface }: {
  tool: (call: CustomAnswerCall) => ReturnType<typeof createAskChoiceTool>;
  principalId: string; input: unknown; signal: AbortSignal; emitSurface: SurfaceEmitter;
}) {
  const call: CustomAnswerCall = { split: {} };
  let resourceUri: UIResourceUri | undefined;
  const result = await tool(call).handler({ ctx: { principalId, input, signal, emitSurface: async ({ emission }) => {
    const resource = emission.payload.resource as ReturnType<typeof buildFormSurface>;
    resourceUri = resource.resource.uri;
    await emitSurface({ channel: emission.channel, payload: { resource } });
  } } });
  if (resourceUri && !signal.aborted) await emitSurface({ channel: 'mcp-ui', payload: { resource: buildOutcomeSurface({
    uri: resourceUri, app, title: call.question?.title ?? 'Clarification', state: result.submitted ? 'success' : 'partial',
    message: result.submitted ? 'Answer received.' : 'This choice is closed.',
  }) } });
  return mergeCustomAnswer({ result, split: call.split, note: copy.withPicksNote });
}

export function createDesktopAskChoice(scopeOf: (input: { runId: string }) => ChoiceScope | null) {
  // Use Jini's default five-minute idle timeout and five-and-a-half-minute lifetime.
  const exchanges = createSurfaceExchangeStore({ clock: createSystemClock(), scheduler: createTimeoutScheduler({}),
    idGenerator: { newId: randomUUID }, defaultChannel: 'mcp-ui' });
  const pendingQuestions = createAskChoiceAnswerTicketStore({ now: Date.now, newTicketId: randomUUID, ttlMs: choiceTicketTtlMs });
  const active = new Set<string>();
  const tool = (call: CustomAnswerCall) => createAskChoiceTool({
    toolId: askChoiceToolId, description: 'Ask one short question with concrete options when ambiguity would change the result. The user can choose an option or type their own answer. Do not change anything before a valid answer.',
    permission: 'chat.askChoice', messages, pendingQuestions,
    policy: { authorize: () => {}, inputError: ({ message }) => new ToolInputError({ message }), shapeError: ({ message }) => new ToolInputError({ message }) },
    surfaceExchanges: customAnswerExchanges({ call, exchanges: { open: ({ toolId, principalId, emit }) =>
      exchanges.open({ binding: { toolId, principalId, channel: 'mcp-ui' }, emit: (emission) => emit({ emission: { channel: 'mcp-ui', payload: { resource: emission.payload['resource'] } } }) }) } }),
    presentation: {
      buildResult: () => { throw unavailable(); },
      render: (form, options) => {
        call.question = form.question;
        return renderChoiceForm(form, options?.cancelParams);
      },
    },
  });
  const { descriptor, invocationSchema } = tool({ split: {} });
  const registration: ToolRegistration = {
    descriptor: { ...descriptor, readOnly: true }, invocationSchema,
    policy: { authorize: ({ principal, run }) => principal.id === 'desktop-operator' && canAskDesktopChoice(scopeOf({ runId: run.id })) ? 'allow' : 'deny' },
    handler: async ({ run, input, signal }, { emitSurface } = {}) => {
      const scope = scopeOf({ runId: run.id });
      const principalId = scope?.libraryChatId;
      if (!principalId || !canAskDesktopChoice(scope) || !emitSurface || active.has(principalId)) throw unavailable();
      active.add(principalId);
      try {
        return await runChoice({ tool, principalId, input, signal, emitSurface });
      } finally { active.delete(principalId); }
    },
  };
  return { registration, answer: (input: ChoiceAnswer) => {
    const { conversationId, answer: { __exchangeId: exchangeId, customAnswer, ...params } } = choiceAnswer.parse(input);
    const delivered = exchanges.deliver({ exchangeId, principalId: conversationId,
      params: { ...params, ...(customAnswer !== undefined && { customAnswer: redactSecrets({ input: customAnswer }) }) },
    }, { toolId: askChoiceToolId, channel: 'mcp-ui' });
    if (!delivered.ok) throw unavailable();
    return { delivered: true as const };
  } };
}
