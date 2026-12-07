import { randomUUID } from 'node:crypto';
import type { DeckRenderOperation, LiveDocumentOperation, LiveDocumentCall, LivePageOperation, LiveWorkspaceOperation, TimedLiveDocumentOperation } from '../contracts/live-document.ts';

const exchangeTimeoutMs = 5000;

type Reply = Exclude<LiveDocumentCall, { type: 'read' }>;
type Exchange = { operation: TimedLiveDocumentOperation; resolve: (reply?: Reply) => void };

function sendToRenderer(pending: Map<string, Exchange>, publish: (token: string) => void) {
  return async (operation: LiveWorkspaceOperation, signal: AbortSignal) => {
    signal.throwIfAborted();
    const token = randomUUID();
    const timeoutMs = operation.type === 'exportDeck' ? 60_000 : exchangeTimeoutMs;
    const reply = await new Promise<Reply | undefined>((resolve) => {
      const end = (reply?: Reply) => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        pending.delete(token);
        resolve(reply);
      };
      const abort = () => end();
      const timeout = setTimeout(abort, timeoutMs).unref();
      signal.addEventListener('abort', abort, { once: true });
      pending.set(token, { operation: { ...operation, expiresAt: Date.now() + timeoutMs }, resolve: end });
      publish(token);
    });
    signal.throwIfAborted();
    if (reply?.type === 'failed') throw new Error(reply.error);
    return reply;
  };
}

/** A live editor request belongs to one app turn and can be claimed by its reader once. */
export function createLiveDocumentExchange({ publish }: { publish: (token: string) => void }) {
  const pending = new Map<string, Exchange>();
  const send = sendToRenderer(pending, publish);
  const claimed = new WeakSet<Exchange>();
  const handle = (input: LiveDocumentCall) => {
    const exchange = pending.get(input.token);
    if (!exchange) return;
    if (input.type === 'read') {
      if (claimed.has(exchange)) return;
      claimed.add(exchange);
      return exchange.operation;
    }
    if (claimed.has(exchange)
      && (exchange.operation.type === 'page-control' ? input.type === 'page-reply' || input.type === 'failed' : input.type !== 'page-reply')) {
      exchange.resolve(input);
    }
  };
  return {
    request: async (operation: Extract<LiveDocumentOperation, { type: 'read' | 'update' }>, signal: AbortSignal) => {
      const reply = await send(operation, signal);
      return reply?.type === 'reply' ? reply.snapshot ?? undefined : undefined;
    },
    save: async (operation: Extract<LiveDocumentOperation, { type: 'save' }>, signal: AbortSignal) => {
      const reply = await send(operation, signal);
      if (reply?.type !== 'saved') throw new Error('The live document is unavailable. Keep it open and retry saving.');
      return reply.storedRevision;
    },
    renderDeck: async (operation: DeckRenderOperation, signal: AbortSignal) => {
      const reply = await send(operation, signal);
      if (reply?.type !== 'exported') throw new Error('Slide rendering is unavailable. Keep the app chat open and retry exporting.');
      return reply.bytes;
    },
    pageControl: async (input: Omit<LivePageOperation, 'type'>, signal?: AbortSignal) => {
      const reply = await send({ type: 'page-control', ...input }, signal ?? new AbortController().signal);
      if (reply?.type !== 'page-reply') throw new Error('The current page is unavailable. Keep the chat open and retry.');
      return { result: reply.result, snapshot: reply.snapshot };
    },
    handle, close: () => { for (const exchange of pending.values()) exchange.resolve(); },
  };
}
export type RequestLiveDocument = ReturnType<typeof createLiveDocumentExchange>['request'];
export type SaveLiveDocument = ReturnType<typeof createLiveDocumentExchange>['save'];
export type RenderDeck = ReturnType<typeof createLiveDocumentExchange>['renderDeck'];
export type OperateLivePage = ReturnType<typeof createLiveDocumentExchange>['pageControl'];
