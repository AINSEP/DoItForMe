import { createAiTraceRecorder, type AiTraceRecorder, type AiTraceSink } from '@jini-ai/core/contracts/ai-trace';
import type { ObservabilityPort, OperationTracker, TraceIds } from '@jini-ai/core/contracts/observability';
import type { EventLog } from '@jini-ai/protocol';
import { openSqliteProvider, type TraceOptions } from './sqlite-provider.ts';

type Run = { tracker: OperationTracker; recorder: AiTraceRecorder; tokenLimit?: boolean };

/** The assistant host owns its lifecycle. Observe the shared log only after an append succeeds. */
export function runEvents(sink: AiTraceSink, port: ObservabilityPort, options: Pick<TraceOptions, 'exactSecrets' | 'onFailure'> & { onTurnStart?: () => void }) {
  const live = new Map<string, Run>();
  const start = (runId: string, agentId: string) => {
    const tracker = port.trackOperation({ name: 'agent.run' });
    const recorder = createAiTraceRecorder({ sink, runId, agentId }, {
      traceId: tracker.traceIds?.()?.traceId, provider: agentId, exactSecrets: options.exactSecrets,
      onSinkError: (error) => options.onFailure({ error }),
    });
    live.set(runId, { tracker, recorder });
    recorder.start({});
    options.onTurnStart?.();
  };
  const observe = (runId: string, event: string, data: unknown) => {
    const payload = data && typeof data === 'object' ? data as Record<string, unknown> : {};
    if (event === 'start' && !live.has(runId)) {
      start(runId, typeof payload['agentId'] === 'string' ? payload['agentId'] : 'unknown');
    }
    const run = live.get(runId);
    if (!run) return;
    if (event === 'agent') run.recorder.observe(payload);
    if (event === 'error') run.recorder.observe({ type: 'error', message: payload['message'] });
    if (event === 'end') {
      live.delete(runId);
      finishRun(run, payload['status']);
    }
  };
  const wrap = (log: EventLog): EventLog => ({
    ...log,
    append: async (input, appendOptions) => {
      const saved = await log.append(input, appendOptions);
      try { observe(input.runId, saved.event, saved.data); }
      catch (error) { options.onFailure({ error }); }
      return saved;
    },
    drop: (input) => { live.delete(input.runId); return log.drop(input); },
  });
  const tokenLimit = (id: string) => {
    const run = live.get(id);
    if (run) run.tokenLimit = true;
  };
  return { wrap, tokenLimit, tracker: (id: string) => live.get(id)?.tracker, clear: () => live.clear() };
}

function finishRun(run: Run, status: unknown) {
  const outcome = runOutcome(status);
  const error = run.tokenLimit && outcome === 'cancelled'
    ? { message: 'Token limit reached.', code: 'token_limit' } : undefined;
  run.recorder.finish({ outcome }, { error });
  run.tracker.end({ outcome, failed: outcome === 'failed' });
}

function runOutcome(status: unknown) {
  if (status === 'canceled' || status === 'cancelled') return 'cancelled';
  return status === 'succeeded' ? 'succeeded' : 'failed';
}

/** Keep the same opaque correlation the plugin writes, without a second database reader. */
export function incidentIndex(port: ObservabilityPort) {
  const recent = new Map<string, TraceIds>();
  const remember = (id: string, trace: TraceIds) => {
    recent.set(id, trace);
    if (recent.size > 200) recent.delete(recent.keys().next().value!);
  };
  const activeTrace = () => port.activeTraceIds?.({});
  const reportError: ObservabilityPort['reportError'] = (report) => {
    const { context } = report;
    // A successful batch upload can contain several distinct page failures.
    const current = context.trace ?? (context.origin === 'page' ? undefined : activeTrace());
    const fallback = current ? undefined : port.trackOperation({ name: context.operation });
    const trace = current ?? fallback?.traceIds?.();
    const result = port.reportError({ ...report, context: { ...context, trace } });
    fallback?.end({ outcome: 'failed', failed: true });
    if (context.incidentId && trace) remember(context.incidentId, trace);
    return result;
  };
  return { reportError, incidentSpan: (id: string) => recent.get(id) };
}

export async function openTraceSession(options: TraceOptions) {
  const provider = await openSqliteProvider(options);
  const runs = runEvents(provider.sink, provider.port, options);
  const { reportError, incidentSpan } = incidentIndex(provider.port);
  return {
    file: options.path, port: { ...provider.port, reportError }, incidentSpan, wrap: runs.wrap, tokenLimit: runs.tokenLimit, tracker: runs.tracker,
    async close() {
      runs.clear();
      await provider.close().catch((error) => options.onFailure({ error }));
    },
  };
}
