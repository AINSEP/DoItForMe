import { redactSecrets, type VaultDiagnostics } from '@difm/contracts';
import { redactDiagnosticDetail } from '@jini-ai/core/redaction';

export type ExtensionReporter = VaultDiagnostics;
export function describeFailure(error: unknown, message: string) {
  return new Error(message, { cause: error });
}

export function reportSignInFailure(report: ExtensionReporter | undefined, operation: string, error: unknown) {
  if (!report) return;
  const input = error instanceof Error ? error.message : 'Unknown sign-in failure';
  const reason = redactDiagnosticDetail({ input: redactSecrets({ input }, { redactPii: true }) }, { maxLength: 300 });
  console.warn('[difm] Plugin sign-in failed', operation, reason);
  report({ operation, error: new Error(reason) });
}
