import { randomUUID } from 'node:crypto';
import type { LiveDocumentOperation, LiveDocumentSnapshot, LiveDocumentCall, TimedLiveDocumentOperation } from '../contracts/live-document.ts';

const exchangeTimeoutMs = 5000;

type Exchange = { operation: TimedLiveDocumentOperation; resolve: (snapshot?: LiveDocumentSnapshot) => void };

/** A live editor request belongs to one app turn and can be claimed by its reader once. */
export function createLiveDocumentExchange({ publish }: { publish: (token: string) => void }) {
  const pending = new Map<string, Exchange>();
  const request = (operation: LiveDocumentOperation, signal: AbortSignal) => {
    signal.throwIfAborted();
    const token = randomUUID();
    return new Promise<LiveDocumentSnapshot | undefined>((resolve) => {
      const end = (snapshot?: LiveDocumentSnapshot) => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        pending.delete(token);
        resolve(snapshot);
      };
      const abort = () => end();
      const timeout = setTimeout(abort, exchangeTimeoutMs).unref();
      signal.addEventListener('abort', abort, { once: true });
      pending.set(token, { operation: { ...operation, expiresAt: Date.now() + exchangeTimeoutMs }, resolve: end });
      publish(token);
    });
  };
  const claimed = new WeakSet<Exchange>();
  const handle = (input: LiveDocumentCall) => {
    const exchange = pending.get(input.token);
    if (!exchange) return;
    if (input.type === 'read') {
      if (claimed.has(exchange)) return;
      claimed.add(exchange);
      return exchange.operation;
    }
    if (claimed.has(exchange)) exchange.resolve(input.snapshot ?? undefined);
  };
  return { request, handle, close: () => { for (const exchange of pending.values()) exchange.resolve(); } };
}
export type RequestLiveDocument = ReturnType<typeof createLiveDocumentExchange>['request'];
