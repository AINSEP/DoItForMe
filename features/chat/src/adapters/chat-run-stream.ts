import { classifyAgentServiceFailure } from '@jini-ai/agent-runtime';
import { createChatEventPump } from './chat-event-pump.ts';
import { createReplyStream } from './chat-reply-stream.ts';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import { isAssistantStepBoundary } from '@jini-ai/chat/core';
import { translateRunAgentPayload } from '@jini-ai/chat/core/run-events';
import type { ChatRunStreamPort } from '@difm/contracts';
import { isStepPayload, terminalReplyText } from '../core/run-events.js';
import { createChatRunProjection, type Reply } from './chat-run-projection.ts';
import { watchChatRun } from './chat-run-watchdog.ts';

type Lifecycle = ChatRunStreamPort;
type StreamPorts = {
  lifecycle: Lifecycle; runId: string; agentId: string;
  push?: Parameters<typeof createChatRunProjection>[0]['push'];
  observe?: (event: RunProtocolEvent) => void;
  stopSignal?: AbortSignal;
  cooperative?: boolean;
  allowCredentialDirective?: boolean;
  bufferedText?: () => string;
  rawReplyText?: () => string;
  awaitingInput?: () => boolean;
  idleWarning?: (waiting: boolean) => void;
  finish: (reply: Reply, forced: boolean) => void | Promise<void>;
};

/** Events that end the text before them in the chat pane: a tool call or card, a thinking block (it
 *  closes the open text message), and the usage and status markers @jini-ai/chat treats as step
 *  boundaries. All text before such an event must reach the pane first, or the pane starts a new
 *  paragraph in the middle of the held-back tail of a sentence. */
function endsMessage(event: RunProtocolEvent) {
  if (event.kind !== 'agent') return false;
  if (isStepPayload(event.payload)) return true;
  const translated = translateRunAgentPayload({ payload: event.payload });
  return translated?.kind === 'thinking' || Boolean(translated && isAssistantStepBoundary({ event: translated }));
}

/** Streams the engine's raw reply text in safe chunks a short moment behind the engine. */
function createLivePreview({ live, rawReplyText }: { live: ReturnType<typeof createReplyStream>; rawReplyText?: () => string }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Raw text length at the last whole release. The raw text only grows, so a repeat (one per thinking delta) is skipped.
  let finished = 0;
  const release = (publish: (raw: string) => void) => {
    clearTimeout(timer);
    timer = undefined;
    const raw = rawReplyText?.();
    if (raw) publish(raw);
  };
  const finish = () => {
    const length = rawReplyText?.().length ?? 0;
    if (length === finished) return;
    finished = length;
    release(live.finish);
  };
  return {
    schedule: () => { if (rawReplyText) timer ??= setTimeout(() => release(live.preview), 160).unref(); },
    // Release the whole message before anything that ends it is shown, so a break never lands mid-sentence.
    endMessage: (event: RunProtocolEvent) => { if (rawReplyText && endsMessage(event)) finish(); },
    close: () => clearTimeout(timer),
  };
}

function cooperativeResult() {
  // A synchronous replay can finish before the subscription is returned. Carry
  // errors as values until attached() can surface them to the awaiting caller.
  type Failure = { error: unknown };
  let complete!: (failure?: Failure) => void;
  const result = new Promise<Failure | undefined>((done) => { complete = done; });
  return { complete, wait: async () => {
    const failure = await result;
    if (failure) throw failure.error;
  } };
}

function runTiming(noteDuration: (durationMs: number) => void) {
  let start: number | undefined;
  return (event: RunProtocolEvent) => {
    if (event.kind === 'start') start = event.ts;
    if (start !== undefined && event.kind === 'end' && event.payload.status === 'succeeded') noteDuration(event.ts - start);
  };
}

// A provider refusal can arrive without a matching end event. Let the
// projection translate the reason so raw diagnostics never become chat text.
function refused(agentId: string, event: RunProtocolEvent) {
  if (agentId !== 'opencode' || event.kind !== 'error' || event.payload.error?.retryable) return false;
  const { message, error, failure } = event.payload;
  const code = error?.code ?? failure?.code ?? classifyAgentServiceFailure({ text: message });
  return new Set(['RATE_LIMITED', 'AGENT_AUTH_REQUIRED', 'UPSTREAM_UNAVAILABLE']).has(code ?? '');
}

function projectChatStream({ agentId, push, finish, observe, stopSignal, allowCredentialDirective, bufferedText, rawReplyText, awaitingInput, idleWarning, cooperative }: StreamPorts) {
  let ended: Promise<void> | undefined;
  let unsubscribe: (() => void) | undefined;
  const projection = createChatRunProjection({ agentId, push, allowCredentialDirective });
  const recordTiming = runTiming(projection.noteDuration);
  const live = createReplyStream((delta) => projection.accept({ kind: 'agent', payload: { type: 'text_delta', delta } }));
  const preview = createLivePreview({ live, rawReplyText });
  const close = () => { pump?.close(); preview.close(); watchdog?.close(); const stop = unsubscribe; unsubscribe = undefined; stop?.(); };
  const completion = cooperative ? cooperativeResult() : undefined;
  const settle = async (status: Reply['status'], forced: boolean, notice?: string) =>
    finish(projection.finish({ status, forced, notice }), forced);
  const end = (status: Reply['status'], forced = false, notice?: string) => {
    if (ended) return;
    close();
    ended = settle(status, forced, notice);
    if (completion) void ended.then(() => completion.complete(), (error: unknown) => completion.complete({ error }));
  };
  const watchdog = stopSignal && watchChatRun({ signal: stopSignal, awaitingInput: () => projection.awaitingChoice() || awaitingInput?.() === true,
    idleWarning, interactive: Boolean(rawReplyText), settle: ({ status, message }) => {
    const text = bufferedText?.();
    if (text) live.finish(text);
    end(status, true, message);
  } });
  const accept = (event: RunProtocolEvent) => {
    if (event.kind === 'agent' && event.payload.type === 'text_delta' && !event.payload.delta) preview.schedule();
    else if (event.kind === 'agent' || event.kind === 'error') projection.accept(event);
  };
  const consume = (event: RunProtocolEvent) => {
    if (ended) return;
    preview.endMessage(event);
    observe?.(event);
    watchdog?.observe(event);
    accept(event);
    if (refused(agentId, event)) return end('failed', true);
    if (event.kind === 'end') {
      if (event.payload.failure) projection.accept({ kind: 'error', payload: { message: '', failure: event.payload.failure } });
      const text = terminalReplyText(event.payload);
      if (text) live.finish(text);
      projection.noteEnd(event.payload);
      recordTiming(event);
      end(event.payload.status ?? 'failed');
    } else recordTiming(event);
  };
  const pump = completion && createChatEventPump({ consume, onError: (error) => { close(); completion.complete({ error }); } });
  return {
    event: pump?.accept ?? consume,
    attached: (stop: () => void) => { unsubscribe = stop; if (ended) { unsubscribe = undefined; stop(); } return completion?.wait() ?? ended; },
    fail: close,
  };
}

export async function streamChatRun(ports: StreamPorts): Promise<void> {
  const stream = projectChatStream(ports);
  try {
    const result = await ports.lifecycle.stream({ runId: ports.runId, onEvent: stream.event });
    if (result.kind !== 'ok') throw new Error('Could not subscribe to the assistant reply.');
    // A short run may have ended during replay. Persist before reporting that replay as accepted.
    await stream.attached(result.unsubscribe);
  } catch (error) {
    stream.fail();
    throw error;
  }
}
