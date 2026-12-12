import { tooShortToRedact } from '@difm/contracts';
import { credentialChanged } from '../core/vault-failure.ts';

const reasons = [credentialChanged.message + ' ' + credentialChanged.action, tooShortToRedact, 'The website login changed.'];

export function describeFailure(error: unknown, message: string) {
  // A cancellation must not leak either credential data or native exception text into the renderer.
  if (!(error instanceof Error)) return message;
  if (error.name === 'AbortError') return '';
  // IPC loses the refusal type. Return only catalog copy, never arbitrary exception text.
  const reason = error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '')
    .replace(/^\[DIFM_(?:VAULT_CHANGED|INPUT)\] /u, '')
    .replace(/^Cannot run operation [\w.-]+\. /u, '');
  return reasons.find((copy) => copy === reason) ?? message;
}
