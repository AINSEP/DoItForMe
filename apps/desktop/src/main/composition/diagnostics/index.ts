import { installFatalExceptionHandlers } from '@jini-ai/desktop-host';
import { endOnce, startOperation } from '@jini-ai/core/errors/reporter';
import type { Logger } from '@jini-ai/core/primitives';
import type { RenderCrash } from '../../../contracts/diagnostics.ts';
import path from 'node:path';
import { createDispatcher } from './dispatcher.ts';
import { openErrorLog } from './local-log.ts';
import { makeReporter, type DiagnosticPorts } from './reporter.ts';
import type { EventLog } from '@jini-ai/protocol';
import { masterKeyEnv } from '@difm/contracts';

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

/** Fail closed unless an unpackaged host explicitly opts in with DIFM_AI_TRACE=1. */
export async function createDiagnostics({ userData, version, ports = {}, isPackaged, env = {} }: {
  userData: string; version: string; ports?: Omit<DiagnosticPorts, 'traces'>; isPackaged?: boolean; env?: NodeJS.ProcessEnv;
}) {
  const log = openErrorLog(userData);
  const traces = isPackaged === false && env['DIFM_AI_TRACE'] === '1' ? await startTracing(userData, env) : undefined;
  let knownTool = (_id: string) => false;
  const deps = makeReporter({ knownTool: (id) => knownTool(id), ports: { ...ports, traces: traces?.port }, version, persist: (row) => {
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
  const dispatch = createDispatcher(deps, traces?.tracker);
  return {
    traceEvents: (events: EventLog) => traces?.wrap(events) ?? events,
    bindToolLookup: (lookup: (id: string) => boolean) => { knownTool = lookup; },
    reporter: deps.reporter, dispatch, log, record, incident,
    renderCrash: ({ id, screen, code, cause }: RenderCrash) =>
      incident({ operation: 'difm.render_crash', attributes: { screen, code, ...(cause ? { cause } : {}) }, id }),
    traceFile: traces?.file,
    /** Present only while trace recording is on. */
    queryObservability: traces?.port,
    incidentSpan: (id: string) => traces?.incidentSpan(id),
    closeTraces: () => traces?.close() ?? Promise.resolve(),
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
