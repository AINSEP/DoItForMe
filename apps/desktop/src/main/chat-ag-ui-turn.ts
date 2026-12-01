import { EventType, type AGUIEvent } from '@ag-ui/core';
import { closeAgUiRun, createAgUiTranslationState, translateAgentEventToAgUi } from '@jini-ai/chat/core/ag-ui';
import type { AgentEvent } from '@jini-ai/core/contracts/site/chat-core';
import type { RunEndPayload } from '@jini-ai/protocol';
import { approvalEventName, chatEventNames, isAgUiTerminal, viewEvents } from '../contracts/chat-ag-ui.ts';

type Sink = (event: AGUIEvent) => void;
type Status = NonNullable<RunEndPayload['status']>;

export class ChatAgUiTurn {
  readonly #events: AGUIEvent[] = [];
  readonly #sinks = new Set<Sink>();
  readonly #projection;
  #segmentOffset = 0;
  #segmentId: string;
  #terminal = false;
  daemonRunId?: string;
  messageId?: string;
  settled: Promise<void> = Promise.resolve();

  constructor(readonly runId: string, readonly threadId: string, readonly owner: string) {
    this.#segmentId = runId;
    this.#projection = createAgUiTranslationState({
      ids: { next: ({ prefix, ordinal }) => `${runId}-${prefix}-${ordinal}` },
      customEventNames: chatEventNames,
    });
    this.emit({ type: EventType.RUN_STARTED, threadId, runId });
    this.emit({ type: EventType.STATE_SNAPSHOT, snapshot: { status: 'running' } });
  }

  get segmentId() { return this.#segmentId; }
  get terminal() { return this.#terminal; }

  emit(event: AGUIEvent) {
    this.#events.push(event);
    for (const sink of this.#sinks) sink(event);
    if (isAgUiTerminal({ event })) this.#sinks.clear();
  }

  follow({ sink, replay }: { sink: Sink; replay: boolean }) {
    const start = this.#events[this.#segmentOffset]!;
    sink(start);
    if (replay && this.#segmentOffset) {
      for (const event of this.#events.slice(1, this.#segmentOffset)) {
        // Approval payloads belong to their original segment and only the current one can be answered.
        if (event.type !== EventType.RUN_STARTED && !isAgUiTerminal({ event }) &&
          !(event.type === EventType.CUSTOM && event.name === approvalEventName)) sink(event);
      }
    }
    for (const event of this.#events.slice(this.#segmentOffset + 1)) sink(event);
    if (!isAgUiTerminal({ event: this.#events.at(-1)! })) this.#sinks.add(sink);
    return () => { this.#sinks.delete(sink); };
  }

  beginSegment({ runId }: { runId: string }) {
    const parentRunId = this.#segmentId;
    this.#segmentOffset = this.#events.length;
    this.#segmentId = runId;
    this.emit({ type: EventType.RUN_STARTED, threadId: this.threadId, runId, parentRunId });
  }

  project(event: AgentEvent) {
    for (const frame of translateAgentEventToAgUi({ event, state: this.#projection }, {})) {
      this.emit(event.kind === 'ext' && event.name === 'a2ui' ? viewFrame({ frame, data: event.data }) : frame);
    }
  }

  closeMessage() {
    for (const event of closeAgUiRun({ state: this.#projection }, {})) this.emit(event);
  }

  finish({ status, message }: { status: Status; message?: string }) {
    this.#terminal = true;
    this.closeMessage();
    this.emit({ type: EventType.STATE_DELTA, delta: [{ op: 'replace', path: '/status', value: status }] });
    if (status === 'failed') {
      this.emit({ type: EventType.RUN_ERROR, message: message ?? 'The assistant reply failed.' });
    } else if (status === 'canceled') {
      this.emit({ type: EventType.RUN_ERROR, code: 'abort', message: 'Stopped by the user.' });
    } else {
      this.emit({ type: EventType.RUN_FINISHED, threadId: this.threadId, runId: this.segmentId });
    }
  }
}

function viewFrame({ frame, data }: { frame: AGUIEvent; data: unknown }): AGUIEvent {
  if (frame.type !== EventType.CUSTOM || !data || typeof data !== 'object') return frame;
  return { ...frame, name: 'createSurface' in data ? viewEvents.place : viewEvents.update };
}
