import type { RunProtocolEvent } from '@jini-ai/protocol';
import type { ChatEvent } from '../contracts/bridge.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import { createChatRunProjection, type Reply } from './chat-run-projection.ts';
import { watchChatRun } from './chat-run-watchdog.ts';

type Lifecycle = DesktopChat['host']['lifecycle'];
type StreamPorts = {
  lifecycle: Lifecycle; runId: string; requestId: string; agentId: string;
  push: (event: ChatEvent) => void;
  observe?: (event: RunProtocolEvent) => void;
  stopSignal?: AbortSignal;
  finish: (reply: Reply, forced: boolean) => void | Promise<void>;
};

function projectChatStream({ agentId, requestId, push, finish, observe, stopSignal }: StreamPorts) {
  let ended: Promise<void> | undefined;
  let unsubscribe: (() => void) | undefined;
  const projection = createChatRunProjection({ agentId, requestId, push });
  const settle = async (status: Reply['status'], forced = false) => {
    const reply = projection.finish({ status, forced });
    try {
      await finish(reply, forced);
      const notice = reply.events.find((entry) => entry.kind === 'status');
      if (notice) push({ requestId, kind: 'error', message: notice.label });
      push({ requestId, kind: 'end', status: reply.status });
    } catch (error) {
      console.error('[difm] Could not finish the assistant reply', error);
      push({ requestId, kind: 'error', message: 'Could not save the assistant reply. You can retry your message.' });
      push({ requestId, kind: 'end', status: 'failed' });
    }
  };
  const end = (status: Reply['status'], forced = false) => {
    if (ended) return;
    watchdog?.close();
    unsubscribe?.();
    ended = settle(status, forced);
  };
  const watchdog = stopSignal && watchChatRun({ signal: stopSignal, settle: ({ status, message }) => {
    if (message) projection.accept({ kind: 'error', payload: { message } });
    end(status, true);
  } });
  return {
    event: (event: RunProtocolEvent) => {
      if (ended) return;
      observe?.(event);
      watchdog?.observe(event);
      if (event.kind === 'agent' || event.kind === 'error') projection.accept(event);
      if (event.kind === 'end') end(event.payload.status ?? 'failed');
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
