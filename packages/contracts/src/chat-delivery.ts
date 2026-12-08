import type { ChatAgUiFrame } from './chat-ag-ui.ts';

/** Hosts address streams by owner and detach readers independently of stopping a run. */
export type ChatDelivery = {
  open: (input: { raw: unknown; owner: string; sink: (event: ChatAgUiFrame['event']) => void }) => () => void;
  stop: (input: { runId: string; owner: string }) => Promise<void>;
};
export type ChatContinuation = { liveDocument: (raw: unknown) => unknown };
