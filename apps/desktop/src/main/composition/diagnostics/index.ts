import { installFatalExceptionHandlers } from '@jini-ai/desktop-host';
import { endOnce, startOperation } from '@jini-ai/core/errors/reporter';
import type { Logger } from '@jini-ai/core/primitives';
import type { RenderCrash } from '../../../contracts/diagnostics.ts';
import path from 'node:path';
import { createDispatcher } from './dispatcher.ts';
import { openErrorLog } from './local-log.ts';
import { makeReporter, type DiagnosticPorts } from './reporter.ts';
import type { EventLog } from '@jini-ai/protocol';
import { knownSecretValues, masterKeyEnv, redactSecrets } from '@difm/contracts';
import { combineObservabilityPorts, trackFetch } from '@jini-ai/observability';
import type { ObservabilityPort } from '@jini-ai/core/contracts/observability';
import { incidentIndex, runEvents } from './traces/trace-session.ts';
import { startObservability } from './observability.ts';

export type { DiagnosticPorts } from './reporter.ts';
export type Diagnostics = Awaited<ReturnType<typeof createDiagnostics>>;

async function startTracing(userData: string, env: NodeJS.ProcessEnv) {
  const { openTraceSession } = await import('./traces/trace-session.ts');
  const exactSecrets = [env[masterKeyEnv], env['DIFM_AG_UI_EXTERNAL_TOKEN']].filter((key): key is string => Boolean(key));
  const scenario = env['DIFM_AI_TRACE_SCENARIO'] || 'dev';
  const commit = env['DIFM_AI_TRACE_COMMIT'] || env['GITHUB_SHA'] || 'unknown';
  return openTraceSession({ path: path.join(userData, 'trace.sqlite'), scenario, commit, exactSecrets,
    onFailure: () => console.warn('[difm] Could not write local AI trace data.') });
}

function maskLocalErrors(port: ObservabilityPort): ObservabilityPort {
  return { ...port, reportError: ({ error, context }) => {
    const mask = (input: string) => redactSecrets({ input }, { redactPii: true, exactSecrets: [...knownSecretValues(), ...context.exactSecrets ?? []] });
    const masked = error instanceof Error ? new Error(mask(error.message)) : typeof error === 'string' ? mask(error) : error;
    if (masked instanceof Error && error instanceof Error) {
      masked.name = error.name;
      masked.stack = error.stack && mask(error.stack);
    }
    return port.reportError({ error: masked, context });
  } };
}

function liveObservability(userData: string, version: string, env: NodeJS.ProcessEnv, role: 'main' | 'site-server' | undefined, localProductAnalytics?: boolean) {
  if (!role) return;
  const exactSecrets = [env[masterKeyEnv], env['DIFM_AG_UI_EXTERNAL_TOKEN']].filter((value): value is string => Boolean(value));
  const live = startObservability({ userData, version, role, exactSecrets, localProductAnalytics });
  const masked = maskLocalErrors(live.server.recorder.observability);
  const { reportError, incidentSpan } = incidentIndex(masked);
  const port = { ...masked, reportError };
  const runs = runEvents(live.server.recorder.aiTraceSink, port, { exactSecrets, onTurnStart: live.onTurnStart, onFailure: () => console.warn('[difm] Could not record an AI trace event.') });
  const detach = live.monitorFatal();
  return { ...live, port, incidentSpan, runs, close: async () => {
    detach();
    runs.clear();
    await live.server.close();
  } };
}

function localRecording(live: ReturnType<typeof liveObservability>) {
  return {
    localObservability: live?.server, browserObservability: live?.port, jobSignals: live?.jobSignals,
    bindTraceDatabase: live?.bindDatabase, startupSpanSink: live?.startupSpanSink,
  };
}

function tracingPorts(live: ReturnType<typeof liveObservability>, traces: Awaited<ReturnType<typeof startTracing>> | undefined) {
  return {
    tokenLimit: (runId: string) => {
      live?.runs.tokenLimit(runId);
      traces?.tokenLimit(runId);
    },
    traceEvents: (events: EventLog) => {
      const observed = traces?.wrap(events) ?? events;
      return live?.runs.wrap(observed) ?? observed;
    },
    observeFetch: (fetch: typeof globalThis.fetch) => live ? trackFetch({ fetch, observability: live.port }) : fetch,
    incidentSpan: (id: string) => traces?.incidentSpan(id) ?? live?.incidentSpan(id),
    ...localRecording(live),
    /** Present only while trace recording is on. */
    queryObservability: live && traces ? combineObservabilityPorts({ ports: [traces.port, live.port] }) : live?.port ?? traces?.port,
  };
}

/** The separate development trace still requires an unpackaged host to opt in with DIFM_AI_TRACE=1. */
export async function createDiagnostics({ userData, version, ports = {}, isPackaged, env = {}, role, localProductAnalytics }: {
  userData: string; version: string; ports?: Omit<DiagnosticPorts, 'traces'>; isPackaged?: boolean; env?: NodeJS.ProcessEnv; role?: 'main' | 'site-server'; localProductAnalytics?: boolean;
}) {
  const log = openErrorLog(userData);
  const traces = isPackaged === false && env['DIFM_AI_TRACE'] === '1' ? await startTracing(userData, env) : undefined;
  const live = liveObservability(userData, version, env, role, localProductAnalytics);
  const tracing = tracingPorts(live, traces);
  let knownTool = (_id: string) => false;
  const deps = makeReporter({ knownTool: (id) => knownTool(id), ports: { ...ports, traces: tracing.queryObservability }, version, persist: (row) => {
    // Echo only the reference and fixed operation label. The same record is available from chat.
    if (row.operation !== 'process.fatal') console.error(`[difm] ${row.operation} (${row.id})`);
    log.add(row);
  } });
  const record = ({ operation, error }: { operation: string; error: unknown }) =>
    deps.reporter.record({ operation, step: operation, error });
  const incident = ({ operation, attributes, id }: { operation: string; attributes?: Record<string, string | number>; id?: string }) => {
    if (id && log.get(id)) return { errorId: id };
    const tracker = startOperation({ observability: deps.observability, name: operation, attributes });
    const result = deps.reporter.record({ operation, step: operation, error: new Error(operation), tracker }, { errorId: id, attributes });
    endOnce({ tracker, verdict: { outcome: 'failed', failed: true } });
    return result;
  };
  const dispatch = createDispatcher(deps, traces?.tracker ?? live?.runs.tracker);
  return {
    ...tracing,
    bindToolLookup: (lookup: (id: string) => boolean) => { knownTool = lookup; },
    reporter: deps.reporter, dispatch, log, record, incident,
    renderCrash: ({ id, screen, code, cause }: RenderCrash) =>
      incident({ operation: 'difm.render_crash', attributes: { screen, code, ...(cause ? { cause } : {}) }, id }),
    traceFile: traces?.file,
    closeTraces: async () => {
      await traces?.close();
      await live?.close().catch((error: unknown) => record({ operation: 'observability.close', error }));
    },
  };
}

const fatalLogger: Logger = {
  error: ({ message }) => console.error('[difm]', message), warn: ({ message }) => console.warn('[difm]', message),
  info: () => {},
};

export function installHostFatalHandlers({ reporter, exit }: Pick<Diagnostics, 'reporter'> & { exit?: (args: { code: number }) => void }) {
  return installFatalExceptionHandlers({ logger: fatalLogger, bindFatalEvents: ({ uncaught, rejected }) => {
    process.on('uncaughtException', uncaught);
    process.on('unhandledRejection', rejected);
    return () => {
      process.off('uncaughtException', uncaught);
      process.off('unhandledRejection', rejected);
    };
  } }, { reporter, exit });
}
