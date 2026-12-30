import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';

export const agUiAccept = 'text/event-stream; agui=1';
export const agUiPath = '/__difm/ag-ui';
export const chatEventNames = { usage: 'difm.usage', status: 'difm.status', extensionPrefix: 'difm.ext.' };
export const chatIdleEventName = 'difm.chat-idle';
export const approvalEventName = 'difm.approval';
/** Opens a page in the window whose chat started the run (never in other windows). */
export const openPageEventName = 'difm.open-page';
/** A close that should stop the running answer: the assistant chat takes its Stop button's path. */
export const stopAnswerEventName = 'difm.stop-answer';
export const viewEvents = { place: 'view.place', update: 'view.update' } as const;

export type ChatAgUiRequest = { input: RunAgentInput; deliveryId: string };
export type ChatAgUiFrame = { deliveryId: string; event: AGUIEvent };

export function isAgUiTerminal(event: AGUIEvent): event is Extract<AGUIEvent, { type: EventType.RUN_FINISHED | EventType.RUN_ERROR }> {
  return event.type === EventType.RUN_FINISHED || event.type === EventType.RUN_ERROR;
}

export const viewRevisionPath = '/difmViewRevision';
export const viewRevisionChanged = 'difm:view-revision';
