import { Worker } from 'node:worker_threads';
import type { ChatFailureReporter } from '@difm/contracts';
import type { Method, Outbox, OutboxResponse, Result } from './notification-outbox-protocol.ts';

type Waiter = (worker: Worker | Error) => void;
type Request = { resolve: (result: Result) => void; reject: (error: unknown) => void };
const stopped = () => new Error('Notification storage is closed.');
const maxBackoffMs = 4_000;

class RestartingOutboxWorker {
  #pending = new Map<number, Request>();
  #waiters = new Set<Waiter>();
  #next = 0;
  #child?: Worker;
  #usable = false;
  #restart?: NodeJS.Timeout;
  #backoffMs = 250;
  #closed = false;
  #outage?: Error;

  readonly #file: string;
  readonly #report?: ChatFailureReporter;

  constructor(file: string, report?: ChatFailureReporter) {
    this.#file = file;
    this.#report = report;
    this.#start();
  }

  #rejectInFlight(error: Error) {
    for (const row of this.#pending.values()) row.reject(error);
    this.#pending.clear();
  }

  #notifyWaiters(worker: Worker | Error) {
    for (const resume of this.#waiters) resume(worker);
    this.#waiters.clear();
  }

  #scheduleRestart() {
    if (this.#closed) return;
    this.#restart = setTimeout(() => this.#start(), this.#backoffMs);
    this.#restart.unref();
    this.#backoffMs = Math.min(this.#backoffMs * 2, maxBackoffMs);
  }

  #reportCrash(error: Error) {
    // Each restart creates a new Error. Reuse the incident until storage answers again.
    if (this.#outage?.message === error.message && this.#outage.name === error.name) return this.#outage;
    this.#outage = error;
    this.#report?.({ operation: 'notification.outbox.worker', error });
    return error;
  }

  #start() {
    this.#restart = undefined;
    if (this.#closed) return;
    try {
      this.#connect(new Worker(new URL('./notification-outbox-worker.js', import.meta.url), { workerData: this.#file }));
    } catch (error) {
      const failure = error instanceof Error ? error : new Error('Could not start notification storage.');
      this.#notifyWaiters(this.#reportCrash(failure));
      this.#scheduleRestart();
    }
  }

  #connect(child: Worker) {
    this.#child = child;
    this.#usable = true;
    const startedAt = Date.now();
    child.once('error', (error) => this.#fail(error));
    child.once('exit', (code) => {
      this.#fail(new Error(`Notification storage worker exited (${code}).`));
      this.#child = undefined;
      if (Date.now() - startedAt >= 30_000) this.#backoffMs = 250;
      this.#scheduleRestart();
    });
    child.on('message', (message: OutboxResponse) => {
      this.#outage = undefined;
      const row = this.#pending.get(message.id);
      if (!row) return;
      this.#pending.delete(message.id);
      if ('error' in message) row.reject(message.error);
      else row.resolve(message.result);
    });
    this.#notifyWaiters(child);
  }

  #fail(error: Error) {
    if (!this.#usable || this.#closed) return;
    this.#usable = false;
    const failure = this.#reportCrash(error);
    // Do not replay a mutation whose result we lost. Fenced leases recover it if needed.
    this.#rejectInFlight(failure);
  }

  call<K extends Method>(method: K): Outbox[K] {
    return (async (input: Parameters<Outbox[K]>[0]) => {
      const child = this.#closed ? undefined : this.#usable ? this.#child : await new Promise<Worker | Error>((resume) => this.#waiters.add(resume));
      if (this.#closed || !child) throw stopped();
      if (child instanceof Error) throw child;
      return new Promise<Result>((resolve, reject) => {
        const id = ++this.#next;
        child.postMessage({ id, method, input });
        this.#pending.set(id, { resolve, reject });
      });
    }) as Outbox[K];
  }

  async stop() {
    this.#closed = true;
    clearTimeout(this.#restart);
    const error = stopped();
    this.#notifyWaiters(error);
    this.#rejectInFlight(error);
    await this.#child?.terminate();
  }
}

export function startNotificationOutbox(file: string, report?: ChatFailureReporter) {
  const worker = new RestartingOutboxWorker(file, report);
  const outbox: Outbox = {
    claimReady: worker.call('claimReady'), recoverExpired: worker.call('recoverExpired'),
    beginDispatch: worker.call('beginDispatch'), complete: worker.call('complete'),
  };
  return { outbox, stop: () => worker.stop() };
}
