import type { RunAgentPayload, RunProtocolEvent } from '@jini-ai/protocol';
import type { Reply } from './chat-run-projection.ts';

const turnLimitMs = 10 * 60_000;
const chatStartupLimitMs = 150_000;
const chatIdleLimitMs = 120_000;
const idleWarningMs = 30_000;
const terminalGraceMs = 8_000;
const stopGraceMs = 3_000;

type Outcome = { status: Reply['status']; message?: string };

const materialActivity = new Set(['text_delta', 'thinking_delta', 'tool_use', 'tool_result', 'a2ui', 'mcp-ui']);

function isTerminalUsage(payload: RunAgentPayload) {
  return payload.type === 'usage' && (payload.stopReason === 'end_turn' || payload.stopReason === 'stop_sequence');
}

function bindIdleWarning(publish?: (waiting: boolean) => void, awaitingInput?: () => boolean) {
  let warned = false;
  const warn = () => {
    if (awaitingInput?.()) { timer?.refresh(); return; }
    warned = true;
    publish?.(true);
  };
  let timer = publish ? setTimeout(warn, idleWarningMs).unref() : undefined;
  return (restart: boolean) => {
    clearTimeout(timer);
    if (warned) publish?.(false);
    warned = false;
    timer = restart && publish ? setTimeout(warn, idleWarningMs).unref() : undefined;
  };
}

export function watchChatRun({ signal, settle, awaitingInput, interactive, idleWarning }: {
  signal: AbortSignal; settle: (outcome: Outcome) => void; awaitingInput?: () => boolean; interactive?: boolean; idleWarning?: (waiting: boolean) => void;
}) {
  let grace: ReturnType<typeof setTimeout> | undefined;
  let connected = false;
  const resetWarning = bindIdleWarning(interactive ? idleWarning : undefined, awaitingInput);
  const timeout = () => {
    if (awaitingInput?.()) { idle?.refresh(); return; }
    settle({ status: 'failed', message: 'The assistant stopped responding. You can retry your message.' });
  };
  let idle = interactive ? setTimeout(timeout, chatStartupLimitMs).unref() : undefined;
  const activity = () => {
    if (!interactive) return;
    resetWarning(true);
    clearTimeout(idle);
    idle = setTimeout(timeout, chatIdleLimitMs).unref();
  };
  const deadline = setTimeout(() => settle({ status: 'failed', message: 'The assistant took too long. You can retry your message.' }), turnLimitMs).unref();
  const stop = () => {
    resetWarning(false);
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
      resetWarning(false);
      clearTimeout(idle);
      clearTimeout(deadline);
      clearTimeout(grace);
      signal.removeEventListener('abort', stop);
    },
  };
}
