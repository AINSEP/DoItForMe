import type { JsonValue } from '@jini-ai/protocol';

export const failureCopy = {
  expired: 'The approval card expired before anyone answered. Ask again if you still want to delete it.',
  nativeApproval: 'The selected agent needs your approval to use its built-in tools.',
  nativeApprovalWithTools: 'The selected agent needs your approval to use these built-in tools',
  unsupported: 'The selected agent cannot use built-in tools with the current permissions.',
  limit: 'The selected agent reached its usage limit.',
  unavailable: 'The selected agent service is temporarily unavailable.',
  generic: 'The assistant could not finish the reply. You can retry your message.',
};

export function nativeToolApprovalText(details: JsonValue | undefined) {
  const keys = details && typeof details === 'object' && !Array.isArray(details) ? details.keys : undefined;
  if (!Array.isArray(keys)) return failureCopy.nativeApproval;
  const names = keys.filter((key): key is string => typeof key === 'string' && /^[a-z][\w.:-]{0,79}$/iu.test(key))
    .map((key) => key.replaceAll('_', ' '));
  return names.length ? failureCopy.nativeApprovalWithTools + ' (' + names.join(', ') + ').' : failureCopy.nativeApproval;
}
