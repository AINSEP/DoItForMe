export const failureCopy = {
  expired: 'The approval card expired before anyone answered. Ask again if you still want to do it.',
  nativeApproval: 'The selected agent needs your approval to use its built-in tools.',
  nativeApprovalWithTools: 'The selected agent needs your approval to use these built-in tools',
  unsupported: 'The selected agent cannot use built-in tools with the current permissions.',
  openCodeSwitches: 'This OpenCode model runs only in a chat with every Full CLI access switch on. Turn them all on under Agent permissions in chat settings, or choose Claude Code, Codex, Gemini (agy) or a free OpenCode model from opencode/.',
  openCodeChatOnly: 'This OpenCode model runs only in a chat. For scheduled and background jobs, choose Claude Code, Codex, Gemini (agy) or a free OpenCode model from opencode/.',
  freeLimit: 'The selected agent reached its free usage limit.',
  limit: 'The selected agent reached its usage limit.',
  limitReset: 'It was set to reset at {time}.',
  limitResetOnDay: 'It was set to reset on {time}.',
  unavailable: 'The selected agent service is temporarily unavailable.',
  start: 'The assistant could not start. You can retry your message.',
  generic: 'The assistant could not finish the reply. You can retry your message.',
  promptTooLong: 'This request is too long for the selected agent. Shorten the message, attach fewer files, or start a new chat.',
  programNotFound: 'The selected agent program was not found. Install it or choose another agent, then send your message again.',
  unsupportedChoice: 'The selected agent or model is not supported. Choose another agent or model, then send your message again.',
  toolServer: 'The tools this chat needs did not start. Send your message again. If it keeps failing, restart Do It For Me.',
  permissionRefused: 'The agent was refused permission for an action with no one able to approve it. Send your message again, or choose another agent.',
  noReply: 'The agent returned no reply. Send your message again, or choose another agent or model.',
  uploadLost: 'An attachment did not finish uploading. Add it again.',
  uploadPending: 'Still uploading an attachment.',
  stepLimit: 'This reply stopped at its step limit. Continue to let it finish.',
  outputLimit: 'This reply was cut off at its output limit, so it is incomplete. Continue to get the rest.',
};

export function nativeToolApprovalText(details: unknown) {
  const keys = details && typeof details === 'object' && 'keys' in details ? details.keys : undefined;
  if (!Array.isArray(keys)) return failureCopy.nativeApproval;
  const names = keys.filter((key): key is string => typeof key === 'string' && /^[a-z][\w.:-]{0,79}$/iu.test(key))
    .map((key) => key.replaceAll('_', ' '));
  return names.length ? failureCopy.nativeApprovalWithTools + ' (' + names.join(', ') + ').' : failureCopy.nativeApproval;
}
