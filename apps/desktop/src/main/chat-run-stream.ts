import { createReplyStream } from './chat-reply-stream.ts';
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
  rawReplyText?: () => string;
  awaitingInput?: () => boolean;
  finish: (reply: Reply, forced: boolean) => void | Promise<void>;
};

function projectChatStream({ agentId, push, finish, observe, stopSignal, allowCredentialDirective, bufferedText, rawReplyText, awaitingInput }: StreamPorts) {
  let ended: Promise<void> | undefined;
  let unsubscribe: (() => void) | undefined;
  const projection = createChatRunProjection({ agentId, push, allowCredentialDirective });
  const append = (delta: string) => projection.accept({ kind: 'agent', payload: { type: 'text_delta', delta } });
  const live = createReplyStream(append);
  let preview: ReturnType<typeof setTimeout> | undefined;
  const flushPreview = () => {
    preview = undefined;
    const raw = rawReplyText?.();
    if (raw) live.preview(raw);
  };
  const close = () => { clearTimeout(preview); watchdog?.close(); unsubscribe?.(); };
  const settle = async (status: Reply['status'], forced = false) => {
    await finish(projection.finish({ status, forced }), forced);
  };
  const end = (status: Reply['status'], forced = false) => {
    if (ended) return;
    close();
    ended = settle(status, forced);
  };
  const watchdog = stopSignal && watchChatRun({ signal: stopSignal, awaitingInput, interactive: Boolean(rawReplyText), settle: ({ status, message }) => {
    if (message) projection.accept({ kind: 'error', payload: { message } });
    const text = bufferedText?.();
    if (text) live.finish(text);
    end(status, true);
  } });
  const accept = (event: RunProtocolEvent) => {
    if (event.kind === 'agent' && event.payload.type === 'text_delta' && !event.payload.delta) {
      if (rawReplyText) preview ??= setTimeout(flushPreview, 160).unref();
    } else if (event.kind === 'agent' || event.kind === 'error') projection.accept(event);
  };
  return {
    event: (event: RunProtocolEvent) => {
      if (ended) return;
      observe?.(event);
      watchdog?.observe(event);
      accept(event);
      if (event.kind === 'end') {
        const text = terminalReplyText(event.payload);
        if (text) live.finish(text);
        end(event.payload.status ?? 'failed');
      }
    },
    attached: (stop: () => void) => { unsubscribe = stop; if (ended) unsubscribe(); return ended; },
    fail: close,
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
