import type { RunProtocolEvent } from '@jini-ai/protocol';
import type { DesktopChat } from './desktop-chat-main.ts';
import { terminalReplyText } from './run-activity.ts';
import { createChatRunProjection, type Reply } from './chat-run-projection.ts';
import { watchChatRun } from './chat-run-watchdog.ts';

type Lifecycle = DesktopChat['host']['lifecycle'];
type StreamPorts = {
  lifecycle: Lifecycle; runId: string; agentId: string;
  push?: Parameters<typeof createChatRunProjection>[0]['push'];
  observe?: (event: RunProtocolEvent) => void;
  stopSignal?: AbortSignal;
  allowCredentialDirective?: boolean;
  bufferedText?: () => string;
  finish: (reply: Reply, forced: boolean) => void | Promise<void>;
};

function projectChatStream({ agentId, push, finish, observe, stopSignal, allowCredentialDirective, bufferedText }: StreamPorts) {
  let ended: Promise<void> | undefined;
  let unsubscribe: (() => void) | undefined;
  const projection = createChatRunProjection({ agentId, push, allowCredentialDirective });
  const settle = async (status: Reply['status'], forced = false) => {
    await finish(projection.finish({ status, forced }), forced);
  };
  const end = (status: Reply['status'], forced = false) => {
    if (ended) return;
    watchdog?.close();
    unsubscribe?.();
    ended = settle(status, forced);
  };
  const watchdog = stopSignal && watchChatRun({ signal: stopSignal, settle: ({ status, message }) => {
    if (message) projection.accept({ kind: 'error', payload: { message } });
    const text = bufferedText?.();
    if (text) projection.accept({ kind: 'agent', payload: { type: 'text_delta', delta: text } });
    end(status, true);
  } });
  return {
    event: (event: RunProtocolEvent) => {
      if (ended) return;
      observe?.(event);
      watchdog?.observe(event);
      if (event.kind === 'agent' || event.kind === 'error') projection.accept(event);
      if (event.kind === 'end') {
        const text = terminalReplyText(event.payload);
        if (text) projection.accept({ kind: 'agent', payload: { type: 'text_delta', delta: text } });
        end(event.payload.status ?? 'failed');
      }
    },
    attached: (stop: () => void) => { unsubscribe = stop; if (ended) unsubscribe(); return ended; },
    fail: () => { watchdog?.close(); unsubscribe?.(); },
  };
}

export async function streamChatRun(ports: StreamPorts): Promise<void> {
  const stream = projectChatStream(ports);
  try {
    const result = await ports.lifecycle.stream({ runId: ports.runId, onEvent: stream.event });
    if (result.kind !== 'ok') throw new Error('Could not subscribe to the assistant reply.');
    // A short run may have ended during replay. Persist before reporting that replay as accepted.
    await stream.attached(result.unsubscribe);
  } catch (error) {
    stream.fail();
    throw error;
  }
}
