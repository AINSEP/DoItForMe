import { humanizeToolName } from '@jini-ai/chat';
import type { UseChatPaneResult } from '@jini-ai/chat/react/chat-pane';
import { EventType, type AGUIEvent } from '@ag-ui/core';
import { engineFailureAfterStepsCode, engineFailureCode, MAX_CHAT_PROMPT_LENGTH } from '@difm/contracts';
import type { I18nContextValue } from '@jini-ai/ui';

export type EngineFailure = { agentId: string; acted: boolean };

/** Remembers that the last reply failed because of its engine, so the chat can offer a different one. */
export function createEngineFailure() {
  const listeners = new Set<() => void>();
  let agentId = '';
  let failure: EngineFailure | null = null;
  const set = (value: EngineFailure | null) => {
    if (failure === value) return;
    failure = value;
    for (const listener of listeners) listener();
  };
  return {
    start: (next: string) => { agentId = next; set(null); },
    observe: (event: AGUIEvent) => {
      if (event.type !== EventType.RUN_ERROR || !agentId) return;
      const acted = event.code === engineFailureAfterStepsCode;
      if (acted || event.code === engineFailureCode) set({ agentId, acted });
    },
    get: () => failure,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type EngineFailureSource = ReturnType<typeof createEngineFailure>;

type Messages = UseChatPaneResult['conversation']['messages'];
type AgentEvent = NonNullable<Messages[number]['events']>[number];
type ToolUse = Extract<AgentEvent, { kind: 'tool_use' }>;
type Translate = I18nContextValue['t'];

function stepName({ name, input }: ToolUse) {
  const command = (input as { toolId?: unknown } | null)?.toolId;
  return humanizeToolName({ name: typeof command === 'string' ? command : name }, { input });
}

function toolSteps(replies: Messages, t: Translate) {
  const events = replies.flatMap((message) => message.events ?? []);
  const succeeded = new Set(events.flatMap((event) => event.kind === 'tool_result' && !event.isError ? [event.toolUseId] : []));
  const uses = events.filter((event): event is ToolUse => event.kind === 'tool_use');
  const names = (done: boolean) => [...new Set(uses.filter(({ id }) => succeeded.has(id) === done).map((use) => t(stepName(use))))].join(', ');
  return { finished: names(true), unconfirmed: names(false), any: uses.length > 0 };
}

function carryOnText({ request, finished, unconfirmed, t }: { request: string; finished: string; unconfirmed: string; t: Translate }) {
  const lines = [
    t('The last reply stopped partway. Carry on from where it stopped. Do not run finished steps again, and check what happened before repeating any other step.'),
    ...(finished ? [t('Finished steps: {steps}', { steps: finished })] : []),
    ...(unconfirmed ? [t('Steps without a confirmed result: {steps}', { steps: unconfirmed })] : []),
  ].join('\n');
  const asked = t('My request was: {request}', { request });
  return `${lines}\n\n${asked}`.slice(0, MAX_CHAT_PROMPT_LENGTH);
}

/**
 * What to send when a turn is tried again, on this engine or another. The unanswered message goes again only when
 * nothing ran for it; otherwise the engine is told what already happened, so it never repeats a step.
 */
export function nextTryTurn({ messages, acted, t }: { messages: Messages; acted: boolean; t: Translate }) {
  const at = messages.findLastIndex(({ role }) => role === 'user');
  const user = messages[at];
  if (!user) return undefined;
  const steps = toolSteps(messages.slice(at + 1), t);
  const text = acted || steps.any ? carryOnText({ request: user.content, ...steps, t }) : user.content;
  return { text, attachments: user.attachments, folders: user.folders, secretRedaction: user.secretRedaction };
}
