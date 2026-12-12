import { installFatalExceptionHandlers } from '@jini-ai/desktop-host';
import { endOnce, startOperation } from '@jini-ai/core/errors/reporter';
import type { Logger } from '@jini-ai/core/primitives';
import type { RenderCrash } from '../../../contracts/diagnostics.ts';
import path from 'node:path';
import { createDispatcher } from './dispatcher.ts';
import { openErrorLog } from './local-log.ts';
import { makeReporter, type DiagnosticPorts } from './reporter.ts';
import { openTraceStore } from './traces/trace-store.ts';

export type { DiagnosticPorts } from './reporter.ts';
export type Diagnostics = ReturnType<typeof createDiagnostics>;

/** Fail closed unless an unpackaged host explicitly opts in with DIFM_AI_TRACE=1. */
export function createDiagnostics({ userData, version, ports = {}, isPackaged, aiTrace }: {
  userData: string; version: string; ports?: Omit<DiagnosticPorts, 'traces'>; isPackaged?: boolean; aiTrace?: string;
}) {
  const log = openErrorLog(userData);
  const traces = isPackaged === false && aiTrace === '1' ? openTraceStore({ file: path.join(userData, 'traces.db') }) : undefined;
  let knownTool = (_id: string) => false;
  const deps = makeReporter({ knownTool: (id) => knownTool(id), ports: { ...ports, traces: traces?.port }, version, persist: (row) => {
    // Echo only the reference and fixed operation label. The same record is available from chat.
    if (row.operation !== 'process.fatal') console.error(`[difm] ${row.operation} (${row.id})`);
    log.add(row);
  } });
  const record = ({ operation, error }: { operation: string; error: unknown }) =>
    deps.reporter.record({ operation, step: operation, error });
  const incident = ({ operation, attributes, id }: { operation: string; attributes?: Record<string, string>; id?: string }) => {
    if (id && log.get(id)) return { errorId: id };
    const tracker = startOperation({ observability: deps.observability, name: operation, attributes });
    const result = deps.reporter.record({ operation, step: operation, error: new Error(operation), tracker }, { errorId: id, attributes });
    endOnce({ tracker, verdict: { outcome: 'failed', failed: true } });
    return result;
  };
  return {
    bindToolLookup: (lookup: (id: string) => boolean) => { knownTool = lookup; },
    reporter: deps.reporter, dispatch: createDispatcher(deps), log, record, incident,
    renderCrash: ({ id, screen, code }: RenderCrash) => incident({ operation: 'difm.render_crash', attributes: { screen, code }, id }),
    /** The traces.db path while the local store is on. */
    traceFile: traces?.file,
    incidentSpan: (id: string) => traces?.incidentSpan(id),
    /** Commits queued trace rows; resolves immediately when the store is off. */
    settleTraces: () => traces?.settle() ?? Promise.resolve(),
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
