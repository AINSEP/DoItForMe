export const failureCopy = {
  expired: 'The approval card expired before anyone answered. Ask again if you still want to do it.',
  nativeApproval: 'The selected agent needs your approval to use its built-in tools.',
  nativeApprovalWithTools: 'The selected agent needs your approval to use these built-in tools',
  unsupported: 'The selected agent cannot use built-in tools with the current permissions.',
  limit: 'The selected agent reached its usage limit.',
  unavailable: 'The selected agent service is temporarily unavailable.',
  start: 'The assistant could not start. You can retry your message.',
  generic: 'The assistant could not finish the reply. You can retry your message.',
  stepLimit: 'This reply stopped at its step limit. Continue to let it finish.',
};

export function nativeToolApprovalText(details: unknown) {
  const keys = details && typeof details === 'object' && 'keys' in details ? details.keys : undefined;
  if (!Array.isArray(keys)) return failureCopy.nativeApproval;
  const names = keys.filter((key): key is string => typeof key === 'string' && /^[a-z][\w.:-]{0,79}$/iu.test(key))
    .map((key) => key.replaceAll('_', ' '));
  return names.length ? failureCopy.nativeApprovalWithTools + ' (' + names.join(', ') + ').' : failureCopy.nativeApproval;
}
