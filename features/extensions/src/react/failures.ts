/** A cancelled renderer request leaves the previous status intact. */
export function actionableFailure(error: unknown) {
  return !(error instanceof Error && error.name === 'AbortError');
}
