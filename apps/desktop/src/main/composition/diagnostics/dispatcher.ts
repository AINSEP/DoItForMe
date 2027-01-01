import { measureMainWork, trackMainOperation } from './stall-watchdog.ts';
import { ToolInputError } from '@jini-ai/core';
import type { CommandCallerLabels } from '@difm/commands';
import { NOOP_OPERATION_TRACKER, runOperation, type DescribedFailure, type ErrorReporter } from '@jini-ai/core/errors/reporter';
import { RequestRefusal } from './catalog.ts';
import type { ObservabilityPort, OperationTracker } from '@jini-ai/core/contracts/observability';

const dotted = /^[\w-]+(?:\.[\w-]+)+$/u;

export function operationName(name: string) {
  return name.length <= 128 && dotted.test(name) ? name : 'commands.legacy';
}

export class DispatchedFailure extends Error {
  readonly failure: DescribedFailure;
  constructor(failure: DescribedFailure) {
    super(failure.error.message);
    this.failure = failure;
  }
}

/** Text-only MCP clients need the refusal code even when the transport also carries it separately. */
export function refusalMessage({ code, message }: DescribedFailure['error']) {
  return `[${code}] ${message}`;
}

class DispatchedRefusal extends ToolInputError {
  readonly failure: DescribedFailure;
  constructor(failure: DescribedFailure, cause?: unknown) {
    super({ message: refusalMessage(failure.error) });
    this.failure = failure;
    if (cause !== undefined) this.cause = cause;
  }
}

export function priorFailure(error: unknown) {
  for (let depth = 0; depth < 8 && error instanceof Error; depth++, error = error.cause) {
    if (error instanceof DispatchedFailure || error instanceof DispatchedRefusal) return error.failure;
  }
}

export type OperationDispatcher = <T>(name: string, work: () => T | Promise<T>, caller?: CommandCallerLabels, signal?: AbortSignal) => Promise<T>;

/** Caller labels for the local trace store's operation row; the egress reporter drops unapproved attributes. */
function callerAttributes(caller: CommandCallerLabels | undefined) {
  return caller && { 'difm.actor': caller.actor, 'difm.origin': caller.origin, ...(caller.turn ? { 'difm.turn': caller.turn } : {}) };
}

// Operation IDs are diagnostic data. Unrecognized operations can come from plugins.
const actions = new Map([
  ['messaging.connect', 'connect your messaging account'],
  ['messaging.disconnect', 'disconnect your messaging account'],
  ['messaging.pair', 'pair your messaging account'],
  ['messaging.unpair', 'unpair your messaging account'],
  ['messaging.send', 'send your message'],
  ['messaging.status', 'check your messaging account'],
]);

// Waiting for the job returns its history even on failure. Preserve that result for the caller.
function scheduleVerdict(value: unknown) {
  const status = value && typeof value === 'object' && 'status' in value ? value.status : undefined;
  if (status === 'failed') return { outcome: 'failed', failed: true } as const;
  if (status === 'limited' || status === 'interrupted') return { outcome: 'cancelled', failed: false } as const;
  return { outcome: 'completed', failed: false } as const;
}

export function createDispatcher(deps: { reporter: ErrorReporter; observability: ObservabilityPort }, tracker?: (id: string) => OperationTracker | undefined): OperationDispatcher {
  return async <T>(name: string, work: () => T | Promise<T>, caller?: CommandCallerLabels, signal?: AbortSignal): Promise<T> => {
    const operation = operationName(name);
    const attributes = callerAttributes(caller);
    const parent = caller?.turn && tracker?.(caller.turn);
    const boundary = { operation, scope: 'difm', step: operation,
      fallback: { message: `Do It For Me could not ${actions.get(operation) ?? 'complete this action'}.`, action: 'Retry once. If it still fails, share the error ID.' } };
    // A cancellation result carries no error, so keep the abort for callers that inspect the cause.
    let thrown: unknown;
    const execute = () => runOperation({
      classify: operation === 'schedule.run' || operation === 'watch.run_now' ? scheduleVerdict : undefined,
      deps, ...boundary, ...(attributes ? { attributes } : {}), signal,
      work: async () => {
        try { return await trackMainOperation(operation, () => measureMainWork(operation, work)); }
        catch (error) { thrown = error; throw error; }
      },
    }, { audience: 'signed-in' });
    const result = await (parent ? parent.run(execute) : execute());
    if (result.ok) return result.value;
    if ('failure' in result) {
      const { failure } = result;
      throw failure.kind === 'refusal' ? new DispatchedRefusal(failure) : new DispatchedFailure(failure);
    }
    // No settle hook is installed, so only the caller's aborted signal leads here. Answer as for any stopped action:
    // a refusal, with no incident and no error ID. The operation's own tracker has already ended as cancelled.
    const stopped = deps.reporter.describe({ error: new RequestRefusal('CANCELLED'), ...boundary, tracker: NOOP_OPERATION_TRACKER }, { audience: 'signed-in' });
    throw new DispatchedRefusal(stopped, thrown);
  };
}
