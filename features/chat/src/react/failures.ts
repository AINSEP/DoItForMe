/** Keep detail from IPC, user drafts and providers out of the browser console. */
export function reportRendererFailure(error: unknown, operation: string) {
  if (error instanceof Error && error.name === 'AbortError') return;
  const kind = error instanceof TypeError ? 'type error' : error instanceof Error ? 'error' : 'rejection';
  console.warn('[difm]', operation, kind);
}

/** Controls that show the error's own message to their user word it with `operationError` instead. */
export function recordFailureCopy(error: unknown, copy: string) {
  reportRendererFailure(error, copy);
  return copy;
}
