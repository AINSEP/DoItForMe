import type { RunProtocolEvent } from '@jini-ai/protocol';
import type { ChatEvent, ChatSurfaceEvent } from '../contracts/bridge.ts';
import type { DesktopChat } from './desktop-chat-main.ts';

type Lifecycle = DesktopChat['host']['lifecycle'];

export function toChatEvent({ requestId, event }: { requestId: string; event: RunProtocolEvent }): ChatEvent | undefined {
  // Only parsed text is display output. Raw stdout mirrors it and may include internal data.
  if (event.kind === 'agent' && event.payload.type === 'text_delta') {
    return { requestId, kind: 'text', text: event.payload.delta };
  }
  if (event.kind === 'agent' && event.payload.type === 'a2ui') {
    return { requestId, kind: 'ext', name: 'a2ui', data: event.payload.message };
  }
  if (event.kind === 'error') return { requestId, kind: 'error', message: event.payload.message };
  if (event.kind === 'end') return { requestId, kind: 'end', status: event.payload.status ?? 'failed' };
}

export async function streamChatRun({ lifecycle, runId, requestId, push, finish, observe }: {
  lifecycle: Lifecycle; runId: string; requestId: string;
  push: (event: ChatEvent) => void;
  observe?: (event: RunProtocolEvent) => void;
  finish: (reply: { content: string; surfaces: ChatSurfaceEvent[]; status: 'succeeded' | 'failed' | 'canceled' }) => void;
}): Promise<void> {
  let unsubscribe: (() => void) | undefined;
  let ended = false;
  let content = '';
  const surfaces: ChatSurfaceEvent[] = [];
  const result = await lifecycle.stream({ runId, onEvent: (event) => {
    if (ended) return;
    observe?.(event);
    const message = toChatEvent({ requestId, event });
    if (!message) return;
    if (message.kind === 'text') content += message.text;
    if (message.kind === 'ext') surfaces.push({ kind: 'ext', name: message.name, data: message.data });
    if (message.kind === 'end') {
      ended = true;
      unsubscribe?.();
      finish({ content, surfaces, status: message.status });
    }
    push(message);
  } });
  if (result.kind !== 'ok') throw new Error('Could not subscribe to the assistant reply.');
  unsubscribe = result.unsubscribe;
  // A short run may already have ended during the replay inside stream().
  if (ended) unsubscribe();
}
