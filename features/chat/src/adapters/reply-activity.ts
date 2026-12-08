import type { RunLifecycle } from '@jini-ai/daemon';

/** Jini uses this stream to validate completion. DIFM blanks persisted deltas until it can redact the whole reply. */
export function observeReplyActivity(lifecycle: RunLifecycle, hasReplyText: (id: string) => boolean): RunLifecycle {
  return {
    ...lifecycle,
    stream: ({ runId, onEvent }, options) => lifecycle.stream({ runId, onEvent: (event) => {
      if (event.kind === 'agent' && event.payload.type === 'text_delta' && !event.payload.delta && hasReplyText(runId)) {
        onEvent({ ...event, payload: { ...event.payload, delta: '[assistant text]' } });
      } else {
        onEvent(event);
      }
    } }, options),
  };
}
