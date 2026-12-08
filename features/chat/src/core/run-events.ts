import type { RunAgentPayload } from '@jini-ai/protocol';

const stepPayloads = new Set<RunAgentPayload['type']>(['tool_use', 'a2ui', 'mcp-ui']);

/** A tool call or card ends the text before it: that text is a whole message, never a sentence fragment. */
export function isStepPayload(data: RunAgentPayload) {
  return stepPayloads.has(data.type);
}

export function terminalReplyText(payload: unknown): string {
  const text = (payload as { difmReply?: unknown } | undefined)?.difmReply;
  return typeof text === 'string' ? text : '';
}
