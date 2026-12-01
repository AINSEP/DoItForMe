import type { RunProtocolEvent } from '@jini-ai/protocol';
import type { ChatEvent } from '../contracts/bridge.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import { terminalReplyText } from './run-activity.ts';
import { createChatRunProjection, type Reply } from './chat-run-projection.ts';

type Lifecycle = DesktopChat['host']['lifecycle'];

export async function streamChatRun({ lifecycle, runId, requestId, agentId, push, finish, observe }: {
  lifecycle: Lifecycle; runId: string; requestId: string; agentId: string;
  push: (event: ChatEvent) => void;
  observe?: (event: RunProtocolEvent) => void;
  finish: (reply: Reply) => void;
}): Promise<void> {
  let unsubscribe: (() => void) | undefined;
  let ended = false;
  const projection = createChatRunProjection({ agentId, requestId, push });
  const result = await lifecycle.stream({ runId, onEvent: (event) => {
    if (ended) return;
    observe?.(event);
    if (event.kind === 'agent' || event.kind === 'error') projection.accept(event);
    if (event.kind !== 'end') return;
    ended = true;
    unsubscribe?.();
    const text = terminalReplyText(event.payload);
    if (text) projection.accept({ kind: 'agent', payload: { type: 'text_delta', delta: text } });
    const reply = projection.finish({ status: event.payload.status ?? 'failed' });
    finish(reply);
    const notice = reply.events.find((entry) => entry.kind === 'status');
    if (notice) push({ requestId, kind: 'error', message: notice.label });
    push({ requestId, kind: 'end', status: reply.status });
  } });
  if (result.kind !== 'ok') throw new Error('Could not subscribe to the assistant reply.');
  unsubscribe = result.unsubscribe;
  // A short run may already have ended during the replay inside stream().
  if (ended) unsubscribe();
}
