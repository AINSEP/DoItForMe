/** A cancelled renderer request leaves the previous status intact. */
export function actionableFailure(error: unknown) {
  return !(error instanceof Error && error.name === 'AbortError');
}

export function reportSettingsFailure(error: unknown, operation: string) {
  if (error instanceof Error && error.name === 'AbortError') return;
  // Status failures don't need provider errors or values in the renderer console.
  console.warn('[difm]', operation, error instanceof Error ? 'error' : 'rejection');
}
