import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type {
  AgentRunTracker, DbQueryTracker, ErrorReport, ObservabilityPort, OperationAttributes, OperationTracker, OutboundCallTracker, RequestTracker,
} from '@jini-ai/core/contracts/observability';
import { redactSecrets } from '../../../../contracts/redaction.ts';
import type { TraceRow } from './trace-rows.ts';

type Span = { traceId: string; spanId: string };
export type TraceBatch = { rows: TraceRow[]; dropped: number };
export type TraceSink = (batch: TraceBatch) => void;
export type TracePort = { incidentSpan: (id: string) => Span | undefined; port: ObservabilityPort; flush: () => void; dispose: () => void };

const caps = { message: 4096, stack: 16_384, causes: 3 } as const;
const fixedLabel = /^[\w.:/-]{1,128}$/u;
const opaqueId = /^[\w-]{1,80}$/u;
const label = (value: unknown) => typeof value === 'string' && fixedLabel.test(value) ? value : value === undefined ? undefined : 'other';
const opaque = (value: unknown) => typeof value === 'string' && opaqueId.test(value) ? value : undefined;
const hex = (bytes: number) => randomBytes(bytes).toString('hex');

/** A failure's class, never its text: driver and HTTP messages can carry SQL values, URLs or user content. */
function failureLabel(error: unknown) {
  if (error === undefined || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return label(typeof code === 'string' ? code : error instanceof Error ? error.name : 'Error');
}

/** Origin only: paths and queries can carry tokens (bot URLs, signed links) and user data. */
function outboundTarget(url: string) {
  try {
    const { protocol, host } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? `${protocol}//${host}` : protocol;
  } catch (error) {
    // A relative or malformed target is recorded by kind, not by text.
    return error instanceof TypeError ? 'invalid-url' : 'other';
  }
}

function clip(text: string, limit: number) {
  return text.length <= limit ? text : text.slice(0, limit) + ' [truncated]';
}

function causeChain(error: unknown) {
  const parts = [error instanceof Error ? error.stack ?? '' : ''];
  let cause = error instanceof Error ? error.cause : undefined;
  for (let depth = 0; depth < caps.causes && cause !== undefined; depth++) {
    parts.push('Caused by: ' + (cause instanceof Error ? cause.stack ?? cause.message : String(cause)));
    cause = cause instanceof Error ? cause.cause : undefined;
  }
  return parts.filter(Boolean).join('\n');
}

/** Message and stack, plus up to three causes, redacted before they leave this function. */
function describeError(error: unknown, exactSecrets: readonly string[] | undefined) {
  const redact = (input: string, limit: number) => clip(redactSecrets({ input: input.slice(0, limit * 2) }, { redactPii: true, exactSecrets }), limit);
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : 'Non-error value thrown';
  return { message: redact(message, caps.message), stack: redact(causeChain(error), caps.stack) };
}

type QueueOptions = { sink: TraceSink; failed: (error: unknown) => void; flushMs: number; batchSize: number; maxQueue: number; errorReserve: number };
type RowQueue = { enqueue: (row: TraceRow) => void; flush: () => void; lost: (error: unknown) => void; close: () => void };

/** Bounded batches for the sink. Errors keep a reserved share so a burst of operations cannot evict the causes behind error IDs. */
function rowQueue({ sink, failed, flushMs, batchSize, maxQueue, errorReserve }: QueueOptions): RowQueue {
  let queue: TraceRow[] = [];
  let dropped = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const lost = (error: unknown) => {
    dropped++;
    failed(error);
  };
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (!queue.length && !dropped) return;
    const batch = { rows: queue, dropped };
    queue = [];
    dropped = 0;
    try {
      sink(batch);
    } catch (error) {
      // A broken sink loses this batch; it must never reach the command that produced it.
      dropped += batch.rows.length;
      failed(error);
    }
  };
  const enqueue = (row: TraceRow) => {
    if (closed) return;
    if (queue.length >= (row.kind === 'error' ? maxQueue : maxQueue - errorReserve)) {
      dropped++;
      return;
    }
    queue.push(row);
    if (queue.length >= batchSize) flush();
    else if (!timer) {
      timer = setTimeout(flush, flushMs);
      timer.unref?.();
    }
  };
  return { enqueue, flush, lost, close: () => { flush(); closed = true; } };
}

type Clocks = { now: () => number; clock: () => number };

/** Spans nest through AsyncLocalStorage; each tracker ends once and never throws into the work it measures. */
function spans(queue: RowQueue, { now, clock }: Clocks) {
  const scope = new AsyncLocalStorage<Span>();
  const begin = () => {
    const parent = scope.getStore();
    const span: Span = { traceId: parent?.traceId ?? hex(16), spanId: hex(8) };
    return { parent, span, at: now(), start: clock() };
  };
  const once = <O>(record: (outcome: O, durationMs: number) => void, start: number) => {
    let ended = false;
    return (outcome: O) => {
      if (ended) return;
      ended = true;
      try {
        record(outcome, clock() - start);
      } catch (error) {
        // Telemetry never changes an operation's result.
        queue.lost(error);
      }
    };
  };
  const operation = (name: string, attributes: OperationAttributes | undefined): OperationTracker => {
    const { parent, span, at, start } = begin();
    return {
      run: (fn) => scope.run(span, fn),
      traceIds: () => span,
      end: once(({ outcome, failed }: { outcome: string; failed: boolean }, durationMs) => queue.enqueue({
        kind: 'operation', ...span, ...(parent ? { parentSpanId: parent.spanId } : {}), name: label(name) ?? 'other', at, durationMs,
        outcome: label(outcome), failed, actor: label(attributes?.['difm.actor']), origin: label(attributes?.['difm.origin']),
        turn: opaque(attributes?.['difm.turn']),
      }), start),
    };
  };
  return { current: () => scope.getStore(), begin, once, operation };
}

function callTrackers(queue: RowQueue, track: ReturnType<typeof spans>): Pick<ObservabilityPort, 'trackDbQuery' | 'trackOutboundCall'> {
  return {
    trackDbQuery: ({ system }): DbQueryTracker => {
      const { span, at, start } = track.begin();
      return { run: (fn) => fn(), end: track.once(({ operation, table, error }: { operation: string; table?: string; error?: unknown }, durationMs) => queue.enqueue({
        kind: 'query', ...span, at, system: label(system) ?? 'other', operation: label(operation), table: label(table), durationMs, error: failureLabel(error),
      }), start) };
    },
    trackOutboundCall: ({ method, url }): OutboundCallTracker => {
      const { span, at, start } = track.begin();
      return { run: (fn) => fn(), end: track.once(({ statusCode, error }: { statusCode?: number; error?: unknown }, durationMs) => queue.enqueue({
        kind: 'outbound', ...span, at, method: label(method.toUpperCase()) ?? 'other', target: outboundTarget(url),
        ...(statusCode === undefined ? {} : { status: statusCode }), durationMs, error: failureLabel(error),
      }), start) };
    },
  };
}

function errorReporter(queue: RowQueue, track: ReturnType<typeof spans>, now: () => number) {
  // Keep only current-session correlations, never error text or caller data, for the incident commands.
  const recent = new Map<string, Span & { synthetic: boolean }>();
  const remember = (id: string, span: Span, synthetic: boolean) => {
    const prior = recent.get(id);
    // Match the writer's first-real-cause rule.
    if (!prior || (prior.synthetic && !synthetic)) {
      recent.set(id, { traceId: span.traceId, spanId: span.spanId, synthetic });
      if (recent.size > 200) recent.delete(recent.keys().next().value!);
    }
  };
  const reportError: ObservabilityPort['reportError'] = ({ error, context }: ErrorReport) => {
    try {
      if (!context.incidentId) return;
      const span = track.current() ?? context.trace ?? track.begin().span;
      const synthetic = error instanceof Error && error.message === context.operation && error.cause === undefined;
      queue.enqueue({ kind: 'error', errorId: context.incidentId, at: now(), operation: label(context.operation) ?? 'other',
        traceId: span.traceId, spanId: span.spanId, level: label(context.level), label: label(context.label),
        ...describeError(error, context.exactSecrets), synthetic });
      remember(context.incidentId, span, synthetic);
    } catch (failure) {
      // The incident keeps its ID and safe report; only its local cause is lost.
      queue.lost(failure);
    }
  };
  return { reportError, incidentSpan: (id: string) => recent.get(id) };
}

/** The local ObservabilityPort behind traces.db. Every method is non-throwing and only queues rows; the sink writes off-thread. */
export function createTracePort({ sink, failed = () => undefined, now = Date.now, clock = () => performance.now(), flushMs = 1000, batchSize = 200, maxQueue = 5000, errorReserve = 500 }: {
  sink: TraceSink; failed?: (error: unknown) => void; now?: () => number; clock?: () => number; flushMs?: number; batchSize?: number; maxQueue?: number; errorReserve?: number;
}): TracePort {
  const queue = rowQueue({ sink, failed, flushMs, batchSize, maxQueue, errorReserve });
  const track = spans(queue, { now, clock });
  const { reportError, incidentSpan } = errorReporter(queue, track, now);
  const port: ObservabilityPort = {
    supportsMetric: false,
    metric: () => undefined,
    trackRequest: (): RequestTracker => ({ end: () => undefined }),
    trackOperation: ({ name, attributes }) => track.operation(name, attributes),
    trackAgentRun: ({ runId }): AgentRunTracker => {
      const tracker = track.operation('agent.run', { 'difm.turn': runId });
      return { run: tracker.run, end: ({ status }) => tracker.end({ outcome: status, failed: status === 'failed' }) };
    },
    ...callTrackers(queue, track),
    reportError,
  };
  return { port, incidentSpan, flush: queue.flush, dispose: queue.close };
}
