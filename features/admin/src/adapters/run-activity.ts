import { createHash } from 'node:crypto';
import type { EventLog, RunAgentPayload, RunStartPayload } from '@jini-ai/protocol';
import { redactData, redactSecrets } from '@difm/contracts';
import type { CommandActivity } from './command-activity.ts';
import type { AdminFailure } from '../core/index.ts';
type ObserveRunStartup = (input: { runId: string; event: string; data: unknown }) => void;
import { isBrowserTool, localOperator, type AttemptIdentity, type ToolActivity } from './tool-activity.ts';
import { displayInput, resultSummary } from './tool-row-summary.ts';

const rawEvents = new Set(['stdout', 'stderr']);
const omitted = '[REDACTED:raw output]';

function nativeId(runId: string, toolUseId: string) {
  return createHash('sha256').update(JSON.stringify([runId, toolUseId])).digest('hex');
}

const jiniReadTools = new Set(['search_tools', 'describe_tool', 'read_tool_result', 'search_components', 'describe_component',
  'wait_for', 'get_run', 'get_active_context', 'list_agents', 'check_messages']);
const jiniWriteTools = new Set(['start_run', 'cancel_run']);

function providerTool(tool: Extract<RunAgentPayload, { type: 'tool_use' }>) {
  if (tool.toolOrigin === 'bridge') return;
  const wireName = tool.bridgeCall?.name ?? tool.name;
  const localName = wireName.replace(/^(?:functions\.)?mcp__jini__/i, '');
  if (jiniReadTools.has(localName)) return { source: 'command' as const, descriptor: { id: localName, readOnly: true } };
  if (jiniWriteTools.has(localName)) return { source: 'command' as const, descriptor: { id: localName, readOnly: false } };
  if (tool.bridgeCall || localName !== wireName) return;
  return { source: isBrowserTool(tool.name) ? 'browser' as const : 'native' as const, descriptor: undefined };
}

type NativeAttempt = {
  activity: ToolActivity; runId: string; agent: string; data: RunAgentPayload; pending: Map<string, number>;
};

function observeNativeStart({ activity, runId, agent, data, pending }: Omit<NativeAttempt, 'data'> & {
  data: Extract<RunAgentPayload, { type: 'tool_use' }>;
}) {
  const classification = providerTool(data);
  if (!classification) return;
  const id = nativeId(runId, data.id);
  if (pending.has(id)) return;
  // Match Jini's attempt lifecycle while keeping provider input out of the row.
  const request: AttemptIdentity = { attemptId: id, executionId: null, workspaceId: 'difm', runId, principalId: localOperator,
    toolId: data.name, phase: 'requested', at: new Date().toISOString() };
  activity.begin({ id: request.attemptId, runId: request.runId, principal: request.principalId, agent,
    tool: request.toolId, input: data.input, ...classification });
  pending.set(id, performance.now());
}

function observeNativeFinish({ activity, runId, data, pending }: Omit<NativeAttempt, 'data'> & {
  data: Extract<RunAgentPayload, { type: 'tool_result' }>;
}) {
  if (data.delegatedToolUseId) return;
    const id = nativeId(runId, data.toolUseId);
    const started = pending.get(id);
    if (started === undefined) return;
    activity.finish(id, data.outcome === 'unknown' ? 'unknown' : data.isError ? 'failed' : 'completed', performance.now() - started);
    pending.delete(id);
}

function observeNative(input: NativeAttempt) {
  const { data } = input;
  if (data.type === 'tool_use') observeNativeStart({ ...input, data });
  if (data.type === 'tool_result') observeNativeFinish({ ...input, data });
}

type LiveRun = {
  agent: string; text: string; sawText: boolean; overflow: boolean; step: boolean; pending: Map<string, number>; tools: Map<string, string>;
};
const maxReplyChars = 1_000_000;
// Codex exec reports every agent_message whole, so each text_delta is its own message.
const wholeMessageAgents = new Set(['codex']);

function newLines(text: string, at: 'start' | 'end') {
  return (at === 'start' ? /^\n*/u : /\n*$/u).exec(text)![0].length;
}

/** A blank line (a Markdown paragraph break) between text runs that a tool or card sat between,
 *  matching @jini-ai/chat's ASSISTANT_STEP_SEPARATOR rule for saved content.
 *  The first text after a step starts the new message and always clears the step, even when it is the
 *  reply's first text. Otherwise a reply that opens with a tool call keeps the step set, and its first
 *  streamed chunk ("I", "isn't en") is split from the rest of the sentence. */
function stepSeparator(run: LiveRun, delta: string) {
  if (!delta) return '';
  const boundary = run.step || wholeMessageAgents.has(run.agent);
  run.step = false;
  if (!boundary || !run.text) return '';
  return '\n'.repeat(Math.max(0, 2 - newLines(run.text, 'end') - newLines(delta, 'start')));
}

function bufferText(run: LiveRun | undefined, delta: string) {
  if (!run) return;
  run.sawText ||= Boolean(delta.trim());
  if (run.overflow) return;
  const text = stepSeparator(run, delta) + delta;
  run.overflow = run.text.length + text.length > maxReplyChars;
  run.text = run.overflow ? '' : run.text + text;
}


function markStep(run: LiveRun | undefined, data: RunAgentPayload, isStepPayload: (data: RunAgentPayload) => boolean) {
  if (run && isStepPayload(data)) run.step = true;
}

function scrubToolUse(data: Extract<RunAgentPayload, { type: 'tool_use' }>, run: LiveRun | undefined): RunAgentPayload {
  run?.tools.set(data.id, data.bridgeCall?.name ?? data.name);
  const bridgeCall = data.bridgeCall ? { bridgeCall: { ...data.bridgeCall, input: displayInput(data.bridgeCall.input) } } : {};
  return redactData({ ...data, input: displayInput(data.input), ...bridgeCall });
}

/** Jini 0.7.4 registers check_messages for Codex but its bridge has no claim route, so every call answers 404.
 *  Nothing is lost (queued messages fall back to the next turn), so the row says so instead of showing a failure. */
function isMissingRelay(tool: string, data: Extract<RunAgentPayload, { type: 'tool_result' }>) {
  return /(?:^|__)check_messages$/u.test(tool) && data.isError === true && /\bHTTP 404\b/u.test(data.content);
}
const missingRelay = 'No mid-run messages to deliver: message relay is not available in this app yet. Messages sent during the run go with the next turn.';

/** The row keeps a short redacted error or a one-line summary, never the raw tool output. */
function scrubToolResult(data: Extract<RunAgentPayload, { type: 'tool_result' }>, run: LiveRun | undefined): RunAgentPayload {
  const tool = run?.tools.get(data.toolUseId) ?? '';
  if (isMissingRelay(tool, data)) return { ...data, content: missingRelay, isError: false, media: undefined };
  const content = resultSummary({ tool, content: data.content, isError: data.isError });
  return redactData({ ...data, content, media: undefined });
}

function scrubAgent(data: RunAgentPayload, run: LiveRun | undefined, isStepPayload: (data: RunAgentPayload) => boolean): RunAgentPayload {
  markStep(run, data, isStepPayload);
  if (data.type === 'tool_use') return scrubToolUse(data, run);
  if (data.type === 'text_delta') {
    bufferText(run, data.delta);
    return { ...data, delta: '' };
  }
  if (data.type === 'raw') return { ...data, line: omitted };
  if ('delta' in data) return redactData({ ...data, delta: '' });
  if (data.type === 'tool_result') return scrubToolResult(data, run);
  return redactData(data);
}


function observeAgent({ payload, run, runId, activity, observeResult, report }: {
  payload: RunAgentPayload; run?: LiveRun; runId: string; activity: ToolActivity; observeResult: CommandActivity['observeResult']; report?: AdminFailure;
}) {
  try {
    if (payload.type === 'tool_result') observeResult(payload);
    if (run) observeNative({ activity, runId, agent: run.agent, data: payload, pending: run.pending });
  } catch (error) { report?.({ operation: 'admin.activity.native', error }); }
}

function safeText(run?: LiveRun) {
  if (!run) return '';
  return run.overflow ? 'The reply exceeded the display limit.' : redactSecrets({ input: run.text });
}

const evidenceLimit = 2048;

/** Jini cuts both texts at this length before it knows the saved secrets. The word at a cut can be part of one that
 *  no longer matches, so it is dropped here, also where the same text is repeated in the reason. */
function dropCutWords<T>(value: T): T {
  const cuts: { from: string; to: string }[] = [];
  JSON.stringify(value, (key, text: unknown) => {
    if (typeof text !== 'string' || text.length < evidenceLimit) return text;
    if (key === 'stderrTail') cuts.push({ from: text, to: text.replace(/^\S+/u, '') });
    if (key === 'vendorMessage') cuts.push({ from: text, to: text.replace(/\S+$/u, '') });
    return text;
  });
  if (cuts.length === 0) return value;
  return JSON.parse(JSON.stringify(value, (_key, text: unknown) => typeof text === 'string'
    ? cuts.reduce((result, { from, to }) => result.replaceAll(from, () => to), text) : text)) as T;
}

/** A failed run is stored with Jini's evidence: exit code, signal, vendor message and a bounded, redacted
 *  stderr tail, never the raw output. Those lines can quote an account or a number, so both are removed too. */
function scrubFailure<T>(value: T) {
  return redactData(value, { redactPii: true });
}

function scrubEnd(data: object, run?: LiveRun) {
  const { failure, reason } = data as { failure?: unknown; reason?: unknown };
  return { ...redactData(data), ...(failure === undefined ? {} : { failure: scrubFailure(failure) }),
    ...(reason === undefined ? {} : { reason: scrubFailure(reason) }), ...(run && { difmReply: safeText(run) }) };
}

function scrubOutcome(event: string, data: unknown, run?: LiveRun) {
  if (event === 'end') return scrubEnd(dropCutWords(data as object), run);
  return event === 'error' ? scrubFailure(dropCutWords(data)) : redactData(data);
}

type TraceEvent = { runId: string; event: string; data: unknown };
export type ObserveEvalEvent = (event: TraceEvent) => void;
const evalAgentEvents = new Set(['tool_use', 'tool_result', 'thinking_start', 'thinking_delta', 'text_delta', 'status', 'agent_plugins']);

function traceData(event: string, data: unknown) {
  if (event === 'start' || event === 'end' || event === 'error') return redactData(data);
  if (event !== 'agent') return;
  const payload = data as RunAgentPayload;
  if (!evalAgentEvents.has(payload.type)) return;
  if (payload.type !== 'tool_result') return redactData(payload);
  // Decode structured text before redacting credential-named fields. Media never enters the trace.
  let content: unknown = payload.content;
  try { content = JSON.parse(payload.content) as unknown; } catch (error) { if (!(error instanceof SyntaxError)) throw error; /* plain text */ }
  return redactData({ ...payload, content, media: undefined });
}

function captureEvalEvent(observer: ObserveEvalEvent | undefined, input: TraceEvent) {
  if (!observer) return;
  const data = traceData(input.event, input.data);
  if (data !== undefined) observer({ runId: input.runId, event: input.event, data });
}

/** The event log returns its persisted projection to both live subscribers and replay consumers. */
export function bindRunActivity({ eventLog, activity, observeResult, observePhone, observeStartup, forgetStartup, observeEvalEvent, isStepPayload, report }: {
  eventLog: EventLog; activity: ToolActivity; observeResult: CommandActivity['observeResult'];
  report?: AdminFailure;
  isStepPayload: (data: RunAgentPayload) => boolean;
  observePhone?: (runId: string, payload: RunAgentPayload) => void;
  observeStartup?: ObserveRunStartup;
  forgetStartup?: (runId: string) => void;
  observeEvalEvent?: ObserveEvalEvent;
}) {
  const runs = new Map<string, LiveRun>();
  const textForRun = (runId: string) => safeText(runs.get(runId));
  const rawTextForRun = (runId: string) => runs.get(runId)?.text ?? '';
  const scrub = ({ runId, event, data }: { runId: string; event: string; data: unknown }) => {
    if (event === 'start') {
      runs.set(runId, { agent: (data as RunStartPayload).agentId ?? '', text: '', sawText: false, overflow: false, step: false, pending: new Map(), tools: new Map() });
    }
    const run = runs.get(runId);
    if (event === 'agent') {
      const payload = data as RunAgentPayload;
      observeAgent({ payload, run, runId, activity, observeResult, report });
      try { observePhone?.(runId, payload); }
      catch (error) { report?.({ operation: 'admin.activity.phone', error }); }
      return scrubAgent(payload, run, isStepPayload);
    }
    if (rawEvents.has(event)) return { chunk: omitted };
    return scrubOutcome(event, data, run);
  };
  const log: EventLog = {
    ...eventLog,
    append: async (input, options) => {
      observeStartup?.(input);
      captureEvalEvent(observeEvalEvent, input);
      try {
        const saved = await eventLog.append({ ...input, data: scrub(input) as typeof input.data }, options);
        if (input.event === 'end') runs.delete(input.runId);
        return saved;
      } catch (error) {
        if (input.event === 'start') forgetStartup?.(input.runId);
        throw error;
      }
    },
    drop: (input) => { runs.delete(input.runId); forgetStartup?.(input.runId); return eventLog.drop(input); },
  };
  return { log, textForRun, rawTextForRun, agentForRun: (id: string) => runs.get(id)?.agent ?? '',
    hasReplyText: (id: string) => runs.get(id)?.sawText === true };
}
