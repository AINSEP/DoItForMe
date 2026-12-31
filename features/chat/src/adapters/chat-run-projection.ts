import { visibleChatEvents } from './history-redaction.ts';
import { managedOpenCodeNotice } from '../core/open-code.js';
import { askChoiceToolId, choiceUriPrefix, geminiToolsSetupCode, redactSecrets } from '@difm/contracts';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { viewRevisionPath } from '@difm/contracts';
import { secretCard } from '@difm/contracts';
import { describeFailureCause } from './chat-failure-causes.ts';
import type { RunEndPayload, RunProtocolEvent } from '@jini-ai/protocol';
import { classifyAgentServiceFailure } from '@jini-ai/agent-runtime';
import { terminalReasonNotice, translateRunAgentPayload } from '@jini-ai/chat/core/run-events';
import { mergeAdjacentTextEvents } from '@jini-ai/chat/core';
import { limitNotice } from '../core/limit-notice.js';
import { failureCopy, nativeToolApprovalText } from '../core/run-failure-i18n.js';
import type { ChatReplyEvent, ChatSurfaceEvent } from '@difm/contracts';
import { credentialCardDirective } from '@difm/contracts';

type Status = NonNullable<RunEndPayload['status']>;
/** `cutOff` is the notice for a reply that reached its output limit: whoever needs the whole text must refuse it. */
export type Reply = { content: string; events: ChatReplyEvent[]; status: Status; credentialRequest?: string; cutOff?: string };
type Event = Pick<Extract<RunProtocolEvent, { kind: 'agent' }>, 'kind' | 'payload'>
  | Pick<Extract<RunProtocolEvent, { kind: 'error' }>, 'kind' | 'payload'>;
type StatusNotice = Extract<ChatReplyEvent, { kind: 'status' }>;
type Publish = (event: { kind: 'text'; text: string } | ChatReplyEvent) => void;

const textAuthStarts = ['not logged in', 'please run /login', 'authentication required'];
const authError = /\b(?:not logged in|please run \/login|unauthorized|authentication (?:failed|required|error)|(?:invalid|missing) api key|incorrect api key|(?:status(?: code)?[ :]+|http\s+)401)\b/i;
const authCodes = new Set(['UNAUTHORIZED', 'AUTH_REQUIRED', 'AGENT_AUTH_REQUIRED', 'AUTHENTICATION_FAILED']);
const signIn: Readonly<Record<string, string>> = {
  claude: 'Sign in to Claude Code. Run claude in your terminal and enter /login, then send your message again.',
  opencode: 'OpenCode could not authenticate. Check its saved key in API keys or sign in to the selected provider in your terminal, then retry.',
  'fast-api': 'Check the saved provider key and model access in API keys, then retry.',
  codex: 'Sign in to Codex. Run codex login in your terminal, then send your message again.',
};
const anySignIn = 'Sign in to the selected CLI in your terminal, then send your message again.';
/** Every sign-in notice a failed reply can carry. */
export const signInNotices: readonly string[] = [...Object.values(signIn), anySignIn];

function possibleAuthText({ text }: { text: string }) {
  const start = text.trimStart().toLowerCase();
  return start.length <= 512 && textAuthStarts.some((prefix) => prefix.startsWith(start) || start.startsWith(prefix));
}

function signInRequired({ status, explicit, text }: { status?: Status; explicit: boolean; text: string }) {
  return status === 'failed' && (explicit || authError.test(text));
}

function projectSurface({ payload, choiceCalls }: {
  payload: Extract<Event, { kind: 'agent' }>['payload']; choiceCalls: Map<string, boolean>;
}): ChatSurfaceEvent | undefined {
  if (payload.type === 'tool_use' && payload.name === askChoiceToolId && payload.toolOrigin === 'bridge') choiceCalls.set(payload.id, false);
  if (payload.type === 'tool_result') choiceCalls.delete(payload.toolUseId);
  if (payload.type === 'a2ui') return { kind: 'ext', name: 'a2ui', data: payload.message };
  if (payload.type !== 'mcp-ui') return;
  const resource = choiceCalls.has(payload.toolUseId) ? parseUIResource({ value: payload.resource }) : undefined;
  if (resource?.resource.uri.startsWith(choiceUriPrefix)) {
    choiceCalls.set(payload.toolUseId, true);
    return { kind: 'ext', name: 'mcp-ui', data: resource };
  }
  return projectCredentialCard(payload.resource);
}

export function projectCredentialCard(resource: unknown): ChatSurfaceEvent | undefined {
  const data = (resource as { difmSecretCard?: unknown } | null)?.difmSecretCard;
  const parsed = secretCard.safeParse(data);
  if (parsed.success) return { kind: 'ext', name: 'mcp-ui', data: parsed.data };
}

function forcedFailure({ forced, status, error, text, eventCount }: {
  forced: boolean; status?: Status; error: string; text: string; eventCount: number;
}) {
  return forced && status === 'succeeded' && (Boolean(error) || (!text.trim() && eventCount === 0));
}

/** Usage and thinking are not an answer: a run that only thought or reported its cost has said nothing. */
function answerCount(events: ChatReplyEvent[]) {
  return events.filter((event) => event.kind !== 'usage' && event.kind !== 'thinking').length;
}

const codeNotices: ReadonlyMap<string, string> = new Map([
  ['EXPIRED', failureCopy.expired],
  ['NATIVE_TOOL_POLICY_UNSUPPORTED', failureCopy.unsupported],
  ['RATE_LIMITED', failureCopy.limit],
  ['UPSTREAM_UNAVAILABLE', failureCopy.unavailable],
]);

/** Failures that are part of normal use, so they need no local diagnostic. */
export function describeExpectedChatFailure({ code, details, message }: { code?: string; details?: unknown; message: string }) {
  if (/\bfree usage limit reached\b/iu.test(message)) return failureCopy.freeLimit;
  // Jini's refusal names switch keys and no place to turn them on; say what to do for OpenCode.
  if (code === 'NATIVE_TOOL_APPROVAL_REQUIRED') return message.includes('OpenCode needs your approval') ? failureCopy.openCodeSwitches : nativeToolApprovalText(details);
  // The generic notice for this code would hide why, and this one says what to do.
  if (message.includes(managedOpenCodeNotice)) return managedOpenCodeNotice;
  // A job with a tool list, which OpenCode takes only with the private configuration a free model gets.
  if (message.includes('OpenCode native tool allow-list')) return failureCopy.openCodeChatOnly;
  return codeNotices.get(code ?? '') ?? codeNotices.get(classifyAgentServiceFailure({ text: message }) ?? '');
}

export function describeChatRunFailure(failure: { code?: string; details?: unknown; message: string }) {
  return describeExpectedChatFailure(failure) ?? describeFailureCause(failure);
}

function errorField(error: Error, field: 'code' | 'details') {
  return field in error ? (error as Error & Partial<Record<'code' | 'details', unknown>>)[field] : undefined;
}

/** The daemon can reject before the desktop attaches a stream. Use its structured error when present. */
export function describeChatLaunchFailure(error: unknown, agentId: string) {
  if (!(error instanceof Error)) return failureCopy.start;
  const code = String(errorField(error, 'code') ?? '');
  if (code === geminiToolsSetupCode) return error.message;
  const notice = describeChatRunFailure({ code, details: errorField(error, 'details'), message: error.message });
  if (notice) return notice;
  if (authCodes.has(code) || authError.test(error.message)) return signIn[agentId] ?? anySignIn;
  return failureCopy.start;
}

function terminalFailure({ agentId, auth, notice }: { agentId: string; auth: boolean; notice?: string }): ChatReplyEvent {
  const label = auth ? signIn[agentId] ?? anySignIn : notice ?? failureCopy.generic;
  return { kind: 'status', code: 'run_terminal', label };
}

const asksForSignIn = (code: string | undefined, message: string) => authCodes.has(code ?? '') || authError.test(message);

/** What a reply's error events said. The first one that names a notice keeps it. */
function failureNotes() {
  let [error, needsSignIn] = ['', false];
  let failureMessage: string | undefined;
  let resetsAtMs: number | undefined;
  const record = (payload: Extract<Event, { kind: 'error' }>['payload']) => {
    error ||= payload.message;
    // Only the error event carries the reset time, and it need not be the first one that set the notice.
    resetsAtMs = payload.resetsAtMs ?? resetsAtMs;
    const code = payload.error?.code ?? payload.failure?.code;
    failureMessage ??= describeChatRunFailure({ code, details: payload.error?.details, message: payload.message });
    needsSignIn ||= asksForSignIn(code, payload.message);
  };
  const notice = (fallback?: string) => {
    const chosen = failureMessage ?? fallback;
    return chosen === failureCopy.limit ? limitNotice(resetsAtMs) : chosen;
  };
  return { record, notice, error: () => error, explicitSignIn: () => needsSignIn && !failureMessage };
}

function persistentSurface(event: ChatSurfaceEvent) {
  const body = event.data as { updateDataModel?: { path?: string } } | null;
  return event.name !== 'a2ui' || body?.updateDataModel?.path !== viewRevisionPath;
}

/** The run reports a reply cut off at its step limit as succeeded, so say it was cut off. */
// The output limit ends the same way, with its own reason.
function limited(reply: Reply, { reason, push }: { reason?: string; push?: Publish }): Reply {
  const label = reason === 'output_limit' ? failureCopy.outputLimit : failureCopy.stepLimit;
  const stopped = reply.status === 'succeeded' && terminalReasonNotice({ reason: reason ?? '', notice: { kind: 'status', label } });
  if (!stopped) return reply;
  const notice: StatusNotice = { kind: 'status', code: reason === 'output_limit' ? reason : 'max_tool_turns', label };
  const text = reply.content ? '\n\n' + label : label;
  push?.({ kind: 'text', text });
  push?.(notice);
  return { ...reply, content: reply.content + text, events: [...reply.events, notice], ...(reason === 'output_limit' && { cutOff: label }) };
}

/** Thinking streams in small pieces. Save each stretch as one event, so secret masking sees a key split between two. */
function joinThinking(reply: Reply): Reply {
  // Joining only rebuilds text and thinking events, so every event is still a reply event.
  return { ...reply, events: mergeAdjacentTextEvents({ events: visibleChatEvents(reply.events) }) as ChatReplyEvent[] };
}

function couldBeCredentialDirective(text: string) {
  const start = text.trimStart();
  return credentialCardDirective.startsWith(start) || start.startsWith(credentialCardDirective);
}

function credentialReply({ held, events, status }: { held: string; events: ChatReplyEvent[]; status?: Status }): Reply | undefined {
  const directive = held.trimStart();
  if (!directive.startsWith(credentialCardDirective)) return;
  const credentialRequest = directive.slice(credentialCardDirective.length).trim();
  return { content: '', events, status: status ?? 'failed', ...(status === 'succeeded' ? { credentialRequest } : {}) };
}

function projectDisplay(payload: Extract<Event, { kind: 'agent' }>['payload']) {
  if (!['usage', 'thinking_delta', 'tool_use', 'tool_result'].includes(payload.type)) return;
  const event = translateRunAgentPayload({ payload });
  return event?.kind === 'usage' || event?.kind === 'thinking' || event?.kind === 'tool_use' || event?.kind === 'tool_result' ? event : undefined;
}

export function createChatRunProjection({ agentId, push, allowCredentialDirective }: { agentId: string; push?: Publish; allowCredentialDirective?: boolean }) {
  let [content, held] = ['', ''];
  let endReason: string | undefined;
  const failures = failureNotes();
  const events: ChatReplyEvent[] = [];
  const choiceCalls = new Map<string, boolean>();
  const text = ({ delta }: { delta: string }) => {
    if (!delta) return;
    if (!content) {
      held += delta;
      if (allowCredentialDirective && couldBeCredentialDirective(held)) {
        held = held.slice(0, 1024);
        return;
      }
      if (possibleAuthText({ text: held })) return;
      delta = held;
      held = '';
    }
    content += delta;
    push?.({ kind: 'text', text: delta });
  };
  const accept = ({ kind, payload }: Event) => {
    if (kind === 'error') failures.record(payload);
    else if (payload.type === 'text_delta') text({ delta: payload.delta });
    else {
      const event = projectSurface({ payload, choiceCalls }) ?? projectDisplay(payload);
      if (!event) return;
      if (event.kind !== 'ext' || persistentSurface(event)) events.push(event);
      // The live transport already forwards engine display events as they arrive.
      if (event.kind === 'ext') push?.(event);
    }
  };
  const finish = ({ status, forced = false, notice }: { status?: Status; forced?: boolean; notice?: string }): Reply => {
    const card = allowCredentialDirective && credentialReply({ held, events, status });
    if (!card && forcedFailure({ forced, status, error: notice ?? failures.error(), text: content + held, eventCount: answerCount(events) })) status = 'failed';
    const auth = signInRequired({ status, explicit: failures.explicitSignIn(), text: held });
    // Keep directives private even on failure, while still recording the terminal reason.
    if (status === 'failed') events.push(terminalFailure({ agentId, auth, notice: failures.notice(notice) }));
    return joinThinking(card || limited(finalText({ content, held, auth, push, status, events }), { reason: endReason, push }));
  };
  const noteEnd = ({ reason }: Pick<RunEndPayload, 'reason'>) => { endReason = reason; };
  const noteDuration = (durationMs: number) => {
    if (!(durationMs > 0) || events.some((event) => event.kind === 'usage' && event.durationMs !== undefined)) return;
    const event = { kind: 'usage', durationMs } as const;
    events.push(event);
    push?.(event);
  };
  return { accept, noteEnd, noteDuration, awaitingChoice: () => [...choiceCalls.values()].includes(true), finish };
}

function finalText({ content, held, auth, push, status, events }: {
  content: string; held: string; auth: boolean; push?: Publish; status?: Status; events: ChatReplyEvent[];
}): Reply {
  if (held && !auth) {
    content += held;
    push?.({ kind: 'text', text: held });
  }
  content = redactSecrets({ input: content });
  if (!status) content = [content, 'This reply was interrupted when Do It For Me closed.'].filter(Boolean).join('\n\n');
  return { content, events, status: status ?? 'failed' };
}
