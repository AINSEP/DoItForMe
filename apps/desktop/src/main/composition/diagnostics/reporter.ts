import { randomBytes } from 'node:crypto';
import { createSystemClock } from '@jini-ai/platform/system';
import { createNoopObservabilityPort, type ObservabilityPort, type ErrorReport } from '@jini-ai/core/contracts/observability';
import { createErrorReporter, type ErrorReporter } from '@jini-ai/core/errors/reporter';
import { ToolInputError } from '@jini-ai/core';
import { CommandRefusal, formatInputIssues } from '@difm/commands';
import { z } from 'zod';
import { mintToolErrorId } from '@jini-ai/core/errors/error-id';
import type { Logger } from '@jini-ai/core/primitives';
import { incidentRecord, screenId, type IncidentRecord } from '../../../contracts/diagnostics.ts';
import { redactSecrets } from '../../../contracts/redaction.ts';
import { catalog } from './catalog.ts';
import { operationName, priorFailure } from './dispatcher.ts';

export type DiagnosticPorts = { reporter?: typeof createErrorReporter; observability?: ObservabilityPort };
export const diagnosticId = () => mintToolErrorId({ randomHex: ({ bytes }) => randomBytes(bytes).toString('hex') });
const defaultObservability = createNoopObservabilityPort({});

function operatorRecord(meta: unknown) {
  if (!meta || typeof meta !== 'object') return;
  const { errorId, time, attributes } = meta as { errorId?: unknown; time?: unknown; attributes?: Record<string, unknown> };
  const parsed = incidentRecord.safeParse({ id: errorId, time, operation: attributes?.['operation'],
    code: attributes?.['code'] ?? 'INCIDENT', screen: attributes?.['screen'] });
  return parsed.success ? parsed.data : undefined;
}

/** Exception text can contain arbitrary user content even after token redaction. Export only safe frame positions. */
function safeException(error: unknown, exactSecrets: readonly string[] | undefined) {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const stack = error instanceof Error ? error.stack ?? '' : '';
  const clean = redactSecrets({ input: [message.slice(0, 4096), stack.slice(0, 16_384)].join('\n') }, { redactPii: true, exactSecrets });
  const frames = clean.split('\n').filter((line) => /^\s+at /u.test(line))
    .flatMap((line) => /:(\d{1,7}):(\d{1,7})\)?$/u.exec(line)?.[0] ?? []).slice(0, 12);
  const safe = new Error('DIFM diagnostic incident');
  safe.stack = ['DIFM diagnostic incident', ...frames.map((frame) => '    at <redacted>' + frame.replace(/\)$/u, ''))].join('\n');
  return safe;
}

function approvedLabels(attributes: ErrorReport['context']['attributes']) {
  const { data: screen } = screenId.safeParse(attributes?.['screen']);
  const value = attributes?.['code'];
  return { ...(screen ? { screen } : {}), ...(value === 'RENDER_CRASH' || value === 'TEST_ERROR' ? { code: value } : {}) };
}

function sendReport({ error, context }: ErrorReport, port: ObservabilityPort) {
  const { operation, level, incidentId, attributes, trace, exactSecrets } = context;
  // Do not forward arbitrary attributes supplied by a tool, handler or tracker.
  const { screen, code } = approvedLabels(attributes);
  const labels = { ...(screen ? { screen } : {}), ...(code ? { code } : {}) };
  return port.reportError({ error: safeException(error, exactSecrets), context: {
    operation: operationName(operation), level, incidentId, trace, attributes: labels,
  } });
}

export function makeReporter({ ports, version, persist }: {
  ports: DiagnosticPorts; version: string; persist: (row: IncidentRecord) => void;
}) {
  const observability = ports.observability ?? defaultObservability;
  const write: Logger['error'] = (_message, options) => {
    const row = operatorRecord(options?.meta);
    if (row) persist(row);
  };
  const build = ports.reporter ?? createErrorReporter;
  const local = build({
    catalog, versions: { app: version, jini: '0.7.11' }, ids: { newId: diagnosticId }, clock: createSystemClock(),
    logger: { warn: write, error: write },
    observability: ports.observability ? { reportError: (report) => sendReport(report, observability) } : defaultObservability,
  }, { occurrence: {} });
  return { observability, reporter: correlatedReporter(local) };
}

function correlatedReporter(local: ErrorReporter): ErrorReporter {
  return {
    describe: (input, options) => priorFailure(input.error) ?? describeCatalogFailure(local, { input, options }),
    record: (input, options) => {
      const prior = priorFailure(input.error);
      const errorId = prior?.error.requestId;
      if (errorId) return { errorId, ...(prior.receipt ? { receipt: prior.receipt } : {}) };
      const attributes = { ...approvedLabels(options?.attributes), operation: operationName(input.operation) };
      return local.record(input, { ...options, attributes });
    },
  };
}

function describeCatalogFailure(local: ErrorReporter, { input, options }: {
  input: Parameters<ErrorReporter['describe']>[0]; options: Parameters<ErrorReporter['describe']>[1];
}) {
  const operation = operationName(input.operation);
  const failure = local.describe(input, { ...options, attributes: {
    ...approvedLabels(options?.attributes), operation,
  } });
  if (failure.kind !== 'refusal') return failure;
  const sentence = catalog.sentence({ code: failure.error.code });
  if (!sentence) return failure;
  const error = input.error;
  const reason = error instanceof CommandRefusal ? error.reason
    : error instanceof ToolInputError ? error.message
    : error instanceof z.ZodError ? formatInputIssues(error) : undefined;
  // An explicit INPUT reason may describe an access or state boundary, not a field error.
  const message = reason && failure.error.code === 'DIFM_INPUT' ? `Cannot run operation ${operation}. ${reason}`
    : (reason || sentence.message) + ' ' + sentence.action;
  return { ...failure, error: { ...failure.error, message } };
}
