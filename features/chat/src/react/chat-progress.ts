import { EventType, type AGUIEvent } from '@ag-ui/core';
import { chatIdleEventName, isAgUiTerminal } from '@difm/contracts';

export function createChatProgress() {
  const listeners = new Set<() => void>();
  let step: string | null = null;
  const set = (value: string | null) => {
    if (step === value) return;
    step = value;
    for (const listener of listeners) listener();
  };
  return {
    observe: (event: AGUIEvent) => {
      if (event.type === EventType.CUSTOM && event.name === chatIdleEventName) set(event.value === true ? 'idle' : null);
      if (event.type === EventType.STEP_STARTED) set(event.stepName);
      if (event.type === EventType.TEXT_MESSAGE_CONTENT || isAgUiTerminal(event)) set(null);
    },
    clear: () => set(null),
    get: () => step,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type ChatProgress = ReturnType<typeof createChatProgress>;
