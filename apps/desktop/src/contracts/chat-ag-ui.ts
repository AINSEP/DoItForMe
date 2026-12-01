import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';

export const agUiPath = '/__difm/ag-ui';
export const chatEventNames = { usage: 'difm.usage', status: 'difm.status', extensionPrefix: 'difm.ext.' };
export const approvalEventName = 'difm.approval';
export const viewEvents = { place: 'view.place', update: 'view.update' } as const;

export type ChatAgUiRequest = { input: RunAgentInput; deliveryId: string };
export type ChatAgUiFrame = { deliveryId: string; event: AGUIEvent };

export function isAgUiTerminal({ event }: { event: AGUIEvent }): boolean {
  return event.type === EventType.RUN_FINISHED || event.type === EventType.RUN_ERROR;
}
