import type { RunProtocolEvent } from '@jini-ai/protocol';
import type { Reply } from './chat-run-projection.ts';

const turnLimitMs = 10 * 60_000;
const terminalGraceMs = 8_000;
const stopGraceMs = 3_000;

type Outcome = { status: Reply['status']; message?: string };

export function watchChatRun({ signal, settle }: { signal: AbortSignal; settle: (outcome: Outcome) => void }) {
  let grace: ReturnType<typeof setTimeout> | undefined;
  const deadline = setTimeout(() => settle({ status: 'failed', message: 'The assistant took too long. You can retry your message.' }), turnLimitMs).unref();
  const stop = () => {
    clearTimeout(grace);
    grace = setTimeout(() => settle({ status: 'canceled' }), stopGraceMs).unref();
  };
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) stop();
  return {
    observe: (event: RunProtocolEvent) => {
      if (signal.aborted || event.kind !== 'agent' || event.payload.type !== 'usage') return;
      const reason = event.payload.stopReason;
      if (reason !== 'end_turn' && reason !== 'stop_sequence') return;
      clearTimeout(grace);
      grace = setTimeout(() => settle({ status: 'succeeded' }), terminalGraceMs).unref();
    },
    close: () => {
      clearTimeout(deadline);
      clearTimeout(grace);
      signal.removeEventListener('abort', stop);
    },
  };
}
