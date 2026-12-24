import type { VaultDiagnostics } from '@difm/contracts';

export type ExtensionReporter = VaultDiagnostics;
export function describeFailure(error: unknown, message: string) {
  return new Error(message, { cause: error });
}
