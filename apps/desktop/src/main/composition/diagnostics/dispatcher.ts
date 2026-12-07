import { runOperation, type DescribedFailure, type ErrorReporter } from '@jini-ai/core/errors/reporter';
import type { ObservabilityPort } from '@jini-ai/core/contracts/observability';

const dotted = /^[\w-]+(?:\.[\w-]+)+$/u;

export function operationName(name: string) {
  return name.length <= 128 && dotted.test(name) ? name : 'commands.legacy';
}

export class DispatchedFailure extends Error {
  readonly failure: DescribedFailure;
  constructor(failure: DescribedFailure) {
    const { code, message } = failure.error;
    super(failure.kind === 'incident' ? message : `[${code}] ${message}`);
    this.failure = failure;
  }
}

export function priorFailure(error: unknown) {
  for (let depth = 0; depth < 8 && error instanceof Error; depth++, error = error.cause) {
    if (error instanceof DispatchedFailure) return error.failure;
  }
}

export function createDispatcher(deps: { reporter: ErrorReporter; observability: ObservabilityPort }) {
  return async <T>(name: string, work: () => T | Promise<T>): Promise<T> => {
    const operation = operationName(name);
    const result = await runOperation({
      deps, operation, scope: 'difm', step: operation,
      fallback: { message: `DIFM could not complete ${operation}.`, action: 'Retry once. If it still fails, share the error ID.' },
      work: async () => work(),
    }, { audience: 'signed-in' });
    if (result.ok) return result.value;
    if ('failure' in result) throw new DispatchedFailure(result.failure);
    // No settle hook is installed, so runOperation cannot return a cancellation result here.
    throw new Error('The dispatcher returned an unsupported cancellation result.');
  };
}
