import type { BrowserAction } from '../../contracts/web-transport.ts';

type Confirmation = {
  id: string;
  action: Extract<BrowserAction, { type: 'confirm' }>;
  answer: (accepted: boolean) => void;
};

const requests = new Map<string, Confirmation>();
const listeners = new Set<() => void>();
const publish = () => { for (const listener of listeners) listener(); };

export const browserConfirmations = {
  current: () => requests.values().next().value,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  add: (request: Confirmation) => { requests.set(request.id, request); publish(); },
  remove: (id: string) => { if (requests.delete(id)) publish(); },
  answer: (id: string, accepted: boolean) => {
    const request = requests.get(id);
    if (!request) return;
    requests.delete(id);
    request.answer(accepted);
    publish();
  },
};
