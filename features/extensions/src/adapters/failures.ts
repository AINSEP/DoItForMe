import type { VaultDiagnostics } from '@difm/contracts';

export type ExtensionReporter = VaultDiagnostics;
export function describeFailure(error: unknown, message: string) {
  return new Error(message, { cause: error });
}
export function expectedMissing(error: unknown) {
  return error instanceof Error && ['ENOENT', 'ENOTDIR', 'EACCES'].includes(String((error as NodeJS.ErrnoException).code));
}
export function isAbortFailure(error: unknown) {
  return error instanceof Error && error.name === 'AbortError';
}

/** An individual filesystem probe failed. Other candidates may still be usable. */
export function filesystemProbeFailed(error: unknown) {
  return error instanceof Error && typeof (error as NodeJS.ErrnoException).errno === 'number';
}

export function reportExtensionFailure(error: unknown, operation: string) {
  if (isAbortFailure(error)) return;
  console.warn('[difm]', operation, error instanceof Error ? 'error' : 'rejection');
}
