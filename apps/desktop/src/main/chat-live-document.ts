import { randomUUID } from 'node:crypto';
import type { LiveDocumentOperation, LiveDocumentSnapshot, LiveDocumentCall, LiveWorkspaceOperation, TimedLiveDocumentOperation } from '../contracts/live-document.ts';

import type { PageContextSnapshot } from '../features/first-call/contracts/index.ts';

const exchangeTimeoutMs = 5000;

type Snapshot = LiveDocumentSnapshot | PageContextSnapshot;
type Exchange = { operation: TimedLiveDocumentOperation; resolve: (snapshot?: Snapshot) => void };

/** A live editor request belongs to one app turn and can be claimed by its reader once. */
export function createLiveDocumentExchange({ publish }: { publish: (token: string) => void }) {
  const pending = new Map<string, Exchange>();
  const request = (operation: LiveWorkspaceOperation, signal: AbortSignal) => {
    signal.throwIfAborted();
    const token = randomUUID();
    return new Promise<Snapshot | undefined>((resolve) => {
      const end = (snapshot?: Snapshot) => {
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
    if (claimed.has(exchange) && (input.type === 'context-reply') === (exchange.operation.type === 'context')) {
      exchange.resolve(input.snapshot ?? undefined);
    }
  };
  return {
    request: async (operation: LiveDocumentOperation, signal: AbortSignal) => {
      const snapshot = await request(operation, signal);
      return snapshot && 'html' in snapshot ? snapshot : undefined;
    },
    pageContext: async (signal = new AbortController().signal) => {
      const snapshot = await request({ type: 'context' }, signal);
      return snapshot && 'route' in snapshot ? snapshot : undefined;
    },
    handle, close: () => { for (const exchange of pending.values()) exchange.resolve(); },
  };
}
export type RequestLiveDocument = ReturnType<typeof createLiveDocumentExchange>['request'];
