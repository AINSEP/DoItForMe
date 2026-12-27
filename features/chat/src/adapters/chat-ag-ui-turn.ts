import { pageReloadEvent } from '@difm/contracts';
import type { UIResource } from '@jini-ai/protocol/mcp-ui';
import { liveDocumentEvent } from '@difm/contracts';
import { createLiveDocumentExchange } from './chat-live-document.ts';
import { engineFailure } from './engine-failure.ts';
import { randomUUID } from 'node:crypto';
import { EventType, type AGUIEvent } from '@ag-ui/core';
import { closeAgUiRun, createAgUiTranslationState, translateAgentEventToAgUi } from '@jini-ai/chat/core/ag-ui';
import type { AgentEvent } from '@jini-ai/core/contracts/site/chat-core';
import { editableViewComponentId } from '@difm/contracts';
import type { RunEndPayload } from '@jini-ai/protocol';
import { approvalEventName, chatEventNames, commandDispatchId, openPageEventName, isAgUiTerminal, viewEvents, viewRevisionPath } from '@difm/contracts';

type Sink = (event: AGUIEvent) => void;
type Status = NonNullable<RunEndPayload['status']>;

export class ChatAgUiTurn<Deck = unknown, Format extends string = string> {
  readonly runId: string;
  readonly threadId: string;
  readonly owner: string;
  readonly #events: AGUIEvent[] = [];
  readonly #sinks = new Set<Sink>();
  readonly #projection;
  readonly #dispatchCalls = new Set<string>();
  #segmentOffset = 0;
  #segmentId: string;
  #terminal = false;
  #pendingApprovals = 0;
  readonly #lifetime = new AbortController();
  #step?: string;
  #pausedEvents: AGUIEvent[] | undefined;
  daemonRunId?: string;
  messageId?: string;
  settled: Promise<void> = Promise.resolve();

  constructor({ runId, threadId, owner }: { runId: string; threadId: string; owner: string }) {
    this.runId = runId;
    this.threadId = threadId;
    this.owner = owner;
    this.#segmentId = runId;
    this.#projection = createAgUiTranslationState({
      ids: { next: ({ prefix, ordinal }) => `${runId}-${prefix}-${ordinal}` },
      customEventNames: chatEventNames,
    });
    this.emit({ type: EventType.RUN_STARTED, threadId, runId });
    this.emit({ type: EventType.STATE_SNAPSHOT, snapshot: { status: 'running' } });
    this.step('prepare');
  }

  readonly liveDocument = createLiveDocumentExchange<Deck, Format>({ publish: (token) => {
    for (const sink of this.#sinks) sink({ type: EventType.CUSTOM, name: liveDocumentEvent, value: token });
  } });

  get segmentId() { return this.#segmentId; }
  get awaitingInput() { return this.#pendingApprovals > 0 || this.#pausedEvents !== undefined; }
  get terminal() { return this.#terminal; }

  emit(event: AGUIEvent) {
    if (this.#pausedEvents) {
      this.#pausedEvents.push(event);
      return;
    }
    this.#events.push(event);
    if (event.type === EventType.RUN_FINISHED && event.outcome?.type === 'interrupt') this.#pausedEvents = [];
    for (const sink of this.#sinks) sink(event);
    if (isAgUiTerminal(event)) this.#sinks.clear();
  }

  follow({ sink, replay }: { sink: Sink; replay: boolean }) {
    const start = this.#events[this.#segmentOffset]!;
    sink(start);
    if (replay) this.#replayEarlierSegments(sink);
    // Page switches act on the window that is following at that moment; a window that attaches later only catches up.
    for (const event of this.#events.slice(this.#segmentOffset + 1)) if (!isPageSwitch(event)) sink(event);
    if (!isAgUiTerminal(this.#events.at(-1)!)) this.#sinks.add(sink);
    return () => { this.#sinks.delete(sink); };
  }

  #replayEarlierSegments(sink: Sink) {
    if (!this.#segmentOffset) return;
    for (const event of this.#events.slice(1, this.#segmentOffset)) if (canReplay(event)) sink(event);
  }

  beginSegment({ runId }: { runId: string }) {
    const parentRunId = this.#segmentId;
    const queued = this.#pausedEvents ?? [];
    this.#pausedEvents = undefined;
    const approval = this.#events.findLastIndex((event) => event.type === EventType.CUSTOM && event.name === approvalEventName);
    if (approval !== -1) this.#events.splice(approval, 1);
    this.#segmentOffset = this.#events.length;
    this.#segmentId = runId;
    this.emit({ type: EventType.RUN_STARTED, threadId: this.threadId, runId, parentRunId });
    this.emit({ type: EventType.STATE_SNAPSHOT, snapshot: { status: 'running' } });
    for (const event of queued) this.emit(event);
  }

  get lifetime() { return this.#lifetime.signal; }

  approvalOpened(resource: unknown) {
    this.#pendingApprovals++;
    this.project({ kind: 'ext', name: 'mcp-ui', data: resource });
  }

  approvalClosed(resource: UIResource) {
    this.#pendingApprovals--;
    if (!this.#terminal) this.project({ kind: 'ext', name: 'mcp-ui', data: resource });
  }

  step(stepName: string) {
    if (this.#terminal) return;
    this.closeStep();
    this.#step = stepName;
    this.emit({ type: EventType.STEP_STARTED, stepName });
  }

  private closeStep() {
    if (!this.#step) return;
    this.emit({ type: EventType.STEP_FINISHED, stepName: this.#step });
    this.#step = undefined;
  }

  project(event: AgentEvent) {
    // The daemon gives the continuation its own call ID. Keep it off the transcript
    // while retaining its events in the run log for diagnostics.
    if (event.kind === 'tool_use' && event.name === commandDispatchId) {
      this.#dispatchCalls.add(event.id);
      return;
    }
    if (event.kind === 'tool_result' && this.#dispatchCalls.has(event.toolUseId)) return;
    if (event.kind === 'text') this.closeStep();
    for (const frame of translateAgentEventToAgUi({ event, state: this.#projection })) {
      this.emit(event.kind === 'ext' && event.name === 'a2ui' ? viewFrame({ frame, data: event.data }) : frame);
    }
  }

  selectSection(section: string) {
    this.emit({ type: EventType.CUSTOM, name: 'difm.workspace-section', value: section });
  }

  openPage(page: string) {
    this.emit({ type: EventType.CUSTOM, name: openPageEventName, value: page });
  }

  reloadPage() {
    this.emit({ type: EventType.CUSTOM, name: pageReloadEvent, value: {} });
  }

  closeMessage() {
    for (const event of closeAgUiRun({ state: this.#projection })) this.emit(event);
  }

  finish({ status, message, acted }: { status: Status; message?: string; acted?: boolean }) {
    if (this.#pausedEvents) this.beginSegment({ runId: randomUUID() });
    this.#terminal = true;
    this.#lifetime.abort();
    this.liveDocument.close();
    this.closeStep();
    this.closeMessage();
    this.emit({ type: EventType.STATE_DELTA, delta: [{ op: 'replace', path: '/status', value: status }] });
    if (status === 'failed') {
      const code = message ? engineFailure({ message, acted }) : undefined;
      this.emit({ type: EventType.RUN_ERROR, message: message ?? 'The engine stopped before finishing the reply. You can retry your message.', ...(code && { code }) });
    } else if (status === 'canceled') {
      this.emit({ type: EventType.RUN_ERROR, code: 'abort', message: 'Stopped by the user.' });
    } else {
      this.emit({ type: EventType.RUN_FINISHED, threadId: this.threadId, runId: this.segmentId });
    }
  }
}

function viewFrame({ frame, data }: { frame: AGUIEvent; data: unknown }): AGUIEvent {
  if (frame.type !== EventType.CUSTOM || !data || typeof data !== 'object') return frame;
  const { updateDataModel, updateComponents } = data as {
    updateDataModel?: { path?: string; surfaceId: string; value?: unknown };
    updateComponents?: { components?: { component?: string }[] };
  };
  if (updateDataModel?.path === viewRevisionPath) {
    return { ...frame, name: viewEvents.update, value: { id: updateDataModel.surfaceId, revision: updateDataModel.value } };
  }
  if (updateComponents?.components?.[0]?.component === editableViewComponentId) return { ...frame, name: viewEvents.place };
  return frame;
}

const pageSwitchEvents = new Set(['difm.workspace-section', openPageEventName, pageReloadEvent]);
const isPageSwitch = (event: AGUIEvent) => event.type === EventType.CUSTOM && pageSwitchEvents.has(event.name);
/** Custom events that act once on the live window and are not replayed from earlier segments when a window reattaches. */
const oneShotEvents = new Set([approvalEventName, ...pageSwitchEvents]);

function canReplay(event: AGUIEvent) {
  if (isAgUiTerminal(event) || event.type === EventType.RUN_STARTED) return false;
  return event.type !== EventType.CUSTOM || !oneShotEvents.has(event.name);
}

/** The DIFM deck DTOs carried by the Chat surface adapter. */
export const DesktopChatTurn = ChatAgUiTurn<import('@difm/contracts').SlideDeck, import('@difm/contracts').DeckExportFormat>;
export type DesktopChatTurn = InstanceType<typeof DesktopChatTurn>;
