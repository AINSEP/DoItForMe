import { randomBytes } from 'node:crypto';
import { createSystemClock } from '@jini-ai/platform/system';
import { createNoopObservabilityPort, type ObservabilityPort, type ErrorReport } from '@jini-ai/core/contracts/observability';
import { combineObservabilityPorts } from '@jini-ai/observability';
import { createErrorReporter, type ErrorReporter } from '@jini-ai/core/errors/reporter';
import { ToolInputError } from '@jini-ai/core';
import { CommandRefusal, formatInputIssues } from '@difm/commands';
import { z } from 'zod';
import { mintToolErrorId } from '@jini-ai/core/errors/error-id';
import type { Logger } from '@jini-ai/core/primitives';
import { incidentStep, incidentCause, renderCrashCause, incidentRecord, screenId, type IncidentRecord } from '../../../contracts/diagnostics.ts';
import { redactSecrets } from '../../../contracts/redaction.ts';
import { catalog, UploadStorageError } from './catalog.ts';
import { operationName, priorFailure } from './dispatcher.ts';

/** `observability` is an egress port and only receives safe frames; `traces` is the local traces.db port and receives redacted causes. */
export type DiagnosticPorts = { reporter?: typeof createErrorReporter; observability?: ObservabilityPort; traces?: ObservabilityPort };
export const diagnosticId = () => mintToolErrorId({ randomHex: ({ bytes }) => randomBytes(bytes).toString('hex') });
const defaultObservability = createNoopObservabilityPort({});

function registeredTool(attributes: Record<string, unknown>, knownTool?: (id: string) => boolean) {
  const candidate = attributes['tool.id'] ?? attributes['operation'];
  if (typeof candidate === 'string' && knownTool?.(candidate)) return incidentRecord.shape.tool.safeParse(candidate).data;
}

function operatorRecord(meta: unknown, knownTool?: (id: string) => boolean) {
  if (!meta || typeof meta !== 'object') return;
  const { errorId, time, attributes = {}, step, label } = meta as { step?: unknown; label?: unknown; errorId?: unknown; time?: unknown; attributes?: Record<string, unknown> };
  const parsed = incidentRecord.safeParse({ ...processLabels(attributes), id: errorId, time, operation: attributes['operation'],
    tool: registeredTool(attributes, knownTool), step: incidentStep.safeParse(step).data, cause: incidentCause.safeParse(attributes['cause'] ?? label).data,
    code: attributes['code'] ?? 'INCIDENT', screen: attributes['screen'] });
  return parsed.success ? parsed.data : undefined;
}

/** Exception text can contain arbitrary user content even after token redaction. Export only safe frame positions. */
function safeException(error: unknown, exactSecrets: readonly string[] | undefined) {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const stack = error instanceof Error ? error.stack ?? '' : '';
  const clean = redactSecrets({ input: [message.slice(0, 4096), stack.slice(0, 16_384)].join('\n') }, { redactPii: true, exactSecrets });
  const frames = clean.split('\n').filter((line) => /^\s+at /u.test(line))
    .flatMap((line) => /:(\d{1,7}):(\d{1,7})\)?$/u.exec(line)?.[0] ?? []).slice(0, 12);
  const safe = new Error('Do It For Me diagnostic incident');
  safe.stack = ['Do It For Me diagnostic incident', ...frames.map((frame) => '    at <redacted>' + frame.replace(/\)$/u, ''))].join('\n');
  return safe;
}

function processLabels(attributes: Record<string, unknown>) {
  const names = ['processType', 'reason', 'exitCode', 'runStartedAt', 'runVersion'] as const;
  return Object.fromEntries(names.flatMap((name) => {
    const { data } = incidentRecord.shape[name].safeParse(attributes[name]);
    return data === undefined ? [] : [[name, data] as const];
  }));
}

function rendererLabels(attributes: Record<string, unknown>) {
  const { data: screen } = screenId.safeParse(attributes['screen']);
  const { data: cause } = renderCrashCause.safeParse(attributes['cause']);
  return { ...(screen ? { screen } : {}), ...(cause ? { cause } : {}) };
}

function approvedLabels(attributes: ErrorReport['context']['attributes']) {
  const value = attributes?.['code'];
  const tool = attributes?.['tool.id'];
  return { ...processLabels(attributes ?? {}), ...(typeof tool === 'string' ? { 'tool.id': tool } : {}), ...rendererLabels(attributes ?? {}), ...(value === 'RENDER_CRASH' || value === 'TEST_ERROR' ? { code: value } : {}) };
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

/** Trackers from `port`, error reports through the reporter's own split, so a direct call cannot send a raw error to egress. */
function withReport(port: ObservabilityPort, reportError: ObservabilityPort['reportError']): ObservabilityPort {
  return {
    supportsMetric: port.supportsMetric ?? false, metric: (input, options) => port.metric(input, options),
    trackRequest: (input, options) => port.trackRequest(input, options), trackDbQuery: (input) => port.trackDbQuery(input),
    trackOutboundCall: (input) => port.trackOutboundCall(input), trackAgentRun: (input, options) => port.trackAgentRun(input, options),
    trackOperation: (input) => port.trackOperation(input), reportError,
  };
}

export function makeReporter({ ports, version, persist, knownTool }: {
  knownTool?: (id: string) => boolean; ports: DiagnosticPorts; version: string; persist: (row: IncidentRecord) => void;
}) {
  const egress = ports.observability;
  const local = ports.traces;
  // Trackers fan out to both; the raw error goes only to the local store, egress keeps the safe exception.
  const observability = local && egress ? combineObservabilityPorts({ ports: [local, egress] }) : local ?? egress ?? defaultObservability;
  const reportError = (report: ErrorReport) => {
    local?.reportError(report);
    return egress ? sendReport(report, egress) : undefined;
  };
  const write: Logger['error'] = (_message, options) => {
    const row = operatorRecord(options?.meta, knownTool);
    if (row) persist(row);
  };
  const build = ports.reporter ?? createErrorReporter;
  const reporter = build({
    catalog, versions: { app: version, jini: '0.7.69' }, ids: { newId: diagnosticId }, clock: createSystemClock(),
    logger: { warn: write, error: write },
    observability: local || egress ? { reportError } : defaultObservability,
  }, { occurrence: {} });
  return { observability: local || egress ? withReport(observability, reportError) : observability, reporter: correlatedReporter(reporter) };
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

function incidentFallback(input: Parameters<ErrorReporter['describe']>[0]) {
  return input.error instanceof UploadStorageError
    ? { message: 'The workspace could not save the uploaded file.', action: 'Check available disk space and write access. Retry once.' }
    : input.fallback;
}

function describeCatalogFailure(local: ErrorReporter, { input, options }: {
  input: Parameters<ErrorReporter['describe']>[0]; options: Parameters<ErrorReporter['describe']>[1];
}) {
  const operation = operationName(input.operation);
  const failure = local.describe({ ...input, fallback: incidentFallback(input) }, { ...options, attributes: {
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
