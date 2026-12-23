import { failureCopy } from '../core/run-failure-i18n.js';

/** Reviewed wording per engine error code. The engine's own text is never shown. */
const codeCauses: ReadonlyMap<string, string> = new Map([
  ['AGENT_PROMPT_TOO_LARGE', failureCopy.promptTooLong],
  ['AGENT_BINARY_NOT_RESOLVED', failureCopy.programNotFound],
  ['AGENT_NOT_FOUND', failureCopy.unsupportedChoice],
  ['AGENT_NOT_SUPPORTED', failureCopy.unsupportedChoice],
  ['AGENT_RUNTIME_UNSUPPORTED', failureCopy.unsupportedChoice],
  ['AGENT_MODEL_UNRESOLVED', failureCopy.unsupportedChoice],
  ['MCP_BRIDGE_UNAVAILABLE', failureCopy.toolServer],
  ['LIVE_CHAT_TOOL_SERVER_FAILED', failureCopy.toolServer],
  ['WARM_CHAT_TOOL_SERVER_FAILED', failureCopy.toolServer],
]);

const noReplyCauses: ReadonlyMap<unknown, string> = new Map([
  ['permission_denied', failureCopy.permissionRefused],
  ['mcp_bridge_unavailable', failureCopy.toolServer],
]);

/** The shared runtime writes these endings without a code of their own, or with the code inside the text. */
const fixedEndings: readonly (readonly [RegExp, string])[] = [
  [/\((?:LIVE|WARM)_CHAT_TOOL_SERVER_FAILED\)$/u, failureCopy.toolServer],
  [/^.{1,80} failed: permission denied in headless mode\./u, failureCopy.permissionRefused],
  [/^.{1,80} failed: no output produced\./u, failureCopy.noReply],
  [/^.{1,80} returned no assistant text or tool activity\./u, failureCopy.noReply],
];

function noReplyCause(details: unknown) {
  const reason = details && typeof details === 'object' && 'reason' in details ? details.reason : undefined;
  return noReplyCauses.get(reason) ?? failureCopy.noReply;
}

export function describeFailureCause({ code, details, message }: { code?: string; details?: unknown; message: string }) {
  if (code === 'NO_REPLY') return noReplyCause(details);
  return codeCauses.get(code ?? '') ?? fixedEndings.find(([pattern]) => pattern.test(message))?.[1];
}
