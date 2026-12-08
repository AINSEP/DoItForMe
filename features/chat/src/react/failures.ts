/** Keep detail from IPC, user drafts and providers out of the browser console. */
export function reportRendererFailure(error: unknown, operation: string) {
  if (error instanceof Error && error.name === 'AbortError') return;
  const kind = error instanceof TypeError ? 'type error' : error instanceof Error ? 'error' : 'rejection';
  console.warn('[difm]', operation, kind);
}

export function recordFailureCopy(error: unknown, copy: string) {
  reportRendererFailure(error, copy);
  return copy;
}

/** The audio and skill controls already surface an application-provided message to their user. */
export function describeFailure(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
