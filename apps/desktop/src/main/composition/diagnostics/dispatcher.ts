import { measureMainWork, trackMainOperation } from './stall-watchdog.ts';
import { ToolInputError } from '@jini-ai/core';
import type { CommandCallerLabels } from '@difm/commands';
import { runOperation, type DescribedFailure, type ErrorReporter } from '@jini-ai/core/errors/reporter';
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
  constructor(failure: DescribedFailure) {
    super({ message: refusalMessage(failure.error) });
    this.failure = failure;
  }
}

export function priorFailure(error: unknown) {
  for (let depth = 0; depth < 8 && error instanceof Error; depth++, error = error.cause) {
    if (error instanceof DispatchedFailure || error instanceof DispatchedRefusal) return error.failure;
  }
}

export type OperationDispatcher = <T>(name: string, work: () => T | Promise<T>, caller?: CommandCallerLabels) => Promise<T>;

/** Caller labels for the local trace store's operation row; the egress reporter drops unapproved attributes. */
function callerAttributes(caller: CommandCallerLabels | undefined) {
  return caller && { 'difm.actor': caller.actor, 'difm.origin': caller.origin, ...(caller.turn ? { 'difm.turn': caller.turn } : {}) };
}

export function createDispatcher(deps: { reporter: ErrorReporter; observability: ObservabilityPort }, tracker?: (id: string) => OperationTracker | undefined): OperationDispatcher {
  return async <T>(name: string, work: () => T | Promise<T>, caller?: CommandCallerLabels): Promise<T> => {
    const operation = operationName(name);
    const attributes = callerAttributes(caller);
    const parent = caller?.turn && tracker?.(caller.turn);
    const execute = () => runOperation({
      deps, operation, scope: 'difm', step: operation, ...(attributes ? { attributes } : {}),
      fallback: { message: `Do It For Me could not complete ${operation}.`, action: 'Retry once. If it still fails, share the error ID.' },
      work: async () => trackMainOperation(operation, () => measureMainWork(operation, work)),
    }, { audience: 'signed-in' });
    const result = await (parent ? parent.run(execute) : execute());
    if (result.ok) return result.value;
    if ('failure' in result) {
      const { failure } = result;
      throw failure.kind === 'refusal' ? new DispatchedRefusal(failure) : new DispatchedFailure(failure);
    }
    // No settle hook is installed, so runOperation cannot return a cancellation result here.
    throw new Error('The dispatcher returned an unsupported cancellation result.');
  };
}
