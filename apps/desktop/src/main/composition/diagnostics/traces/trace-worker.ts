import { parentPort, workerData } from 'node:worker_threads';
import { openTraceDb, pruneTraces, writeTraceRows } from './trace-db.ts';
import type { TraceWorkerRequest, TraceWorkerResponse } from './trace-rows.ts';

// The trace writer owns traces.db, so flushes, pruning and integrity checks never run on the main thread.
if (!parentPort || typeof workerData !== 'string') throw new Error('The trace writer needs a traces.db path.');
const port = parentPort;
const file = workerData;
const send = (message: TraceWorkerResponse) => port.postMessage(message);
// Only the stage and error class cross threads: messages can name local paths, and the store shows a fixed notice.
const failedAt = (stage: 'open' | 'prune' | 'write', error: unknown) => send({ type: 'failed', stage, name: error instanceof Error ? error.name : 'Error' });
const hourMs = 60 * 60 * 1000;

try {
  const { db, recreated } = await openTraceDb(file);
  pruneTraces(db, { file, now: Date.now() });
  const prune = setInterval(() => {
    try {
      pruneTraces(db, { file, now: Date.now() });
    } catch (error) {
      failedAt('prune', error);
    }
  }, hourMs);
  prune.unref();
  send({ type: 'ready', recreated });
  port.on('message', (request: TraceWorkerRequest) => {
    try {
      if (request.type === 'rows') writeTraceRows(db, request.rows, request.dropped);
      if (request.type === 'close') {
        clearInterval(prune);
        db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
        db.close();
      }
      if (request.type !== 'rows') send({ type: 'done', id: request.id });
    } catch (error) {
      // A failed batch is dropped; the store reports once and the main thread disables it.
      failedAt('write', error);
    }
  });
} catch (error) {
  failedAt('open', error);
}
