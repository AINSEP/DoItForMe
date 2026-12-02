import type { RunAgentPayload, RunProtocolEvent } from '@jini-ai/protocol';
import type { Reply } from './chat-run-projection.ts';

const turnLimitMs = 10 * 60_000;
const chatStartupLimitMs = 150_000;
const chatIdleLimitMs = 120_000;
const terminalGraceMs = 8_000;
const stopGraceMs = 3_000;

type Outcome = { status: Reply['status']; message?: string };

const materialActivity = new Set(['text_delta', 'thinking_delta', 'tool_use', 'tool_result', 'a2ui', 'mcp-ui']);

function isTerminalUsage(payload: RunAgentPayload) {
  return payload.type === 'usage' && (payload.stopReason === 'end_turn' || payload.stopReason === 'stop_sequence');
}

export function watchChatRun({ signal, settle, awaitingInput, interactive }: {
  signal: AbortSignal; settle: (outcome: Outcome) => void; awaitingInput?: () => boolean; interactive?: boolean;
}) {
  let grace: ReturnType<typeof setTimeout> | undefined;
  let connected = false;
  const timeout = () => {
    if (awaitingInput?.()) { idle?.refresh(); return; }
    settle({ status: 'failed', message: 'The assistant stopped responding. You can retry your message.' });
  };
  let idle = interactive ? setTimeout(timeout, chatStartupLimitMs).unref() : undefined;
  const activity = () => {
    if (!interactive) return;
    clearTimeout(idle);
    idle = setTimeout(timeout, chatIdleLimitMs).unref();
  };
  const deadline = setTimeout(() => settle({ status: 'failed', message: 'The assistant took too long. You can retry your message.' }), turnLimitMs).unref();
  const stop = () => {
    clearTimeout(idle);
    clearTimeout(grace);
    grace = setTimeout(() => settle({ status: 'canceled' }), stopGraceMs).unref();
  };
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) stop();
  return {
    observe: (event: RunProtocolEvent) => {
      if (signal.aborted || event.kind !== 'agent') return;
      const openedSession = event.payload.type === 'status' && !connected && Boolean(event.payload.sessionId);
      if (openedSession) connected = true;
      if (openedSession || materialActivity.has(event.payload.type)) {
        activity();
        clearTimeout(grace);
      }
      if (!isTerminalUsage(event.payload)) return;
      clearTimeout(grace);
      grace = setTimeout(() => settle({ status: 'succeeded' }), terminalGraceMs).unref();
    },
    close: () => {
      clearTimeout(idle);
      clearTimeout(deadline);
      clearTimeout(grace);
      signal.removeEventListener('abort', stop);
    },
  };
}
