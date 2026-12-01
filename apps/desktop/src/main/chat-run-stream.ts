import type { RunProtocolEvent } from '@jini-ai/protocol';
import type { DesktopChat } from './desktop-chat-main.ts';
import { createChatRunProjection, type Reply } from './chat-run-projection.ts';

type Lifecycle = DesktopChat['host']['lifecycle'];

export async function streamChatRun({ lifecycle, runId, agentId, push, finish, observe }: {
  lifecycle: Lifecycle; runId: string; agentId: string;
  push?: Parameters<typeof createChatRunProjection>[0]['push'];
  observe?: (event: RunProtocolEvent) => void;
  finish: (reply: Reply) => void;
}): Promise<void> {
  let unsubscribe: (() => void) | undefined;
  let ended = false;
  const projection = createChatRunProjection({ agentId, push });
  const result = await lifecycle.stream({ runId, onEvent: (event) => {
    if (ended) return;
    observe?.(event);
    if (event.kind === 'agent' || event.kind === 'error') projection.accept(event);
    if (event.kind !== 'end') return;
    ended = true;
    unsubscribe?.();
    const reply = projection.finish({ status: event.payload.status ?? 'failed' });
    finish(reply);
  } });
  if (result.kind !== 'ok') throw new Error('Could not subscribe to the assistant reply.');
  unsubscribe = result.unsubscribe;
  // A short run may already have ended during the replay inside stream().
  if (ended) unsubscribe();
}
