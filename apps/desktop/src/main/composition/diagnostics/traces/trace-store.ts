import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createTracePort, type TracePort } from './trace-port.ts';
import type { TraceWorkerRequest, TraceWorkerResponse } from './trace-rows.ts';

export type TraceStore = TracePort & {
  /** The traces.db path while the local store is on. */
  file: string;
  /** Commits queued trace rows; resolves immediately when the store is off. */
  settle: () => Promise<void>;
  close: () => Promise<void>;
};
// Long enough for a cold worker start (open, integrity check, prune); a quit never waits longer.
const settleTimeoutMs = 5000;
const disabledNotice = '[difm] Local traces are off for this session.';
// Built hosts run the emitted .js; source tests (tsx) run the .ts beside this file.
const built = new URL('./trace-worker.js', import.meta.url);
const workerEntry = existsSync(fileURLToPath(built)) ? built : new URL('./trace-worker.ts', import.meta.url);

/**
 * traces.db: a local, redacted record of operations and error causes, written by a worker. Nothing here leaves the device:
 * causes stay out of chat, tool results, errors.log and diagnostic uploads. Look one up with development/scripts/trace-cause.mjs.
 * Covered: every registry command (timing, outcome, actor/origin/turn), each incident's cause under its ERR id, and DB or
 * outbound calls that reach Jini's trackers through the diagnostics deps. Not covered yet: DIFM's own node:sqlite and fetch
 * calls, and engine subprocess traffic (Claude Code, Codex), which never passes through this process's port.
 * Kept 7 days and about 50 MB; pruned at start and hourly; a corrupt file is deleted and recreated.
 */
/** The writer thread, or undefined when it cannot start; `stop` gets a reason name, empty for a clean exit. */
function startWriter(file: string, { done, stop }: { done: (id: number) => void; stop: (reason: string) => void }) {
  try {
    const worker = new Worker(workerEntry, { workerData: file });
    worker.unref();
    worker.on('message', (message: TraceWorkerResponse) => {
      if (message.type === 'done') done(message.id);
      if (message.type === 'failed') stop(`${message.stage}:${message.name}`);
    });
    worker.on('error', (error) => stop(error.name));
    worker.on('exit', (code) => stop(code === 0 ? '' : 'exit'));
    return worker;
  } catch (error) {
    stop(error instanceof Error ? error.name : 'start failed');
    return undefined;
  }
}

// Legacy traces.db policy, retained for the original store fixtures and archived runs.
/** `traces` opens the local traces.db store (the app and browser hosts); tests and tools leave it off. */
// Current hosts use the opt-in SQLite provider and a separate trace.sqlite schema.
export function openTraceStore({ file }: { file: string }): TraceStore {
  let worker: Worker | undefined;
  let disabled = false;
  let nextId = 0;
  const waiting = new Map<number, () => void>();
  const disable = (reason: string) => {
    if (disabled) return;
    disabled = true;
    // Only a fixed notice: the reason can name local paths.
    if (reason) console.warn(disabledNotice);
    for (const done of waiting.values()) done();
    waiting.clear();
    void worker?.terminate();
  };
  const post = (message: TraceWorkerRequest) => {
    if (!disabled) worker?.postMessage(message);
  };
  const traces = createTracePort({ sink: (batch) => post({ type: 'rows', ...batch }),
    failed: (error) => disable(error instanceof Error ? error.name : 'trace failure') });
  worker = startWriter(file, {
    done: (id) => { waiting.get(id)?.(); waiting.delete(id); },
    stop: disable,
  });
  const request = (type: 'flush' | 'close') => {
    traces.flush();
    if (disabled || !worker) return Promise.resolve();
    const id = ++nextId;
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => { waiting.delete(id); resolve(); }, settleTimeoutMs);
      timer.unref();
      waiting.set(id, () => { clearTimeout(timer); resolve(); });
      post({ type, id });
    });
  };
  return {
    ...traces, file,
    /** Resolves once every queued row is committed (or the store is off), so a snapshot sees them. */
    settle: () => request('flush'),
    close: async () => {
      await request('close');
      traces.dispose();
      disabled = true;
      await worker?.terminate();
    },
  };
}
