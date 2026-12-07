import { Worker } from 'node:worker_threads';
import type { Method, Outbox, OutboxResponse, Result } from './notification-outbox-protocol.ts';

export function startNotificationOutbox(file: string) {
  // A separate thread can commit while the synchronous profile connection waits for SQLite's lock.
  const worker = new Worker(new URL('./notification-outbox-worker.js', import.meta.url), { workerData: file });
  const pending = new Map<number, { resolve: (result: Result) => void; reject: (error: unknown) => void }>();
  let next = 0;
  let failure: Error | undefined;
  const fail = (error: Error) => {
    failure ??= error;
    for (const row of pending.values()) row.reject(error);
    pending.clear();
  };
  worker.on('error', fail);
  worker.on('exit', (code) => fail(new Error(`Notification storage worker exited (${code}).`)));
  worker.on('message', (message: OutboxResponse) => {
    const row = pending.get(message.id);
    if (!row) return;
    pending.delete(message.id);
    if ('error' in message) row.reject(message.error);
    else row.resolve(message.result);
  });
  const call = <K extends Method>(method: K): Outbox[K] => ((input: Parameters<Outbox[K]>[0]) => {
    if (failure) return Promise.reject(failure);
    return new Promise<Result>((resolve, reject) => {
      const id = ++next;
      worker.postMessage({ id, method, input });
      pending.set(id, { resolve, reject });
    });
  }) as Outbox[K];
  const outbox: Outbox = {
    claimReady: call('claimReady'), recoverExpired: call('recoverExpired'),
    beginDispatch: call('beginDispatch'), complete: call('complete'),
  };
  return { outbox, stop: async () => { await worker.terminate(); } };
}
