import { parentPort, workerData } from 'node:worker_threads';
import { openTraceDb, pruneTraces, writeTraceRows } from './trace-db.ts';
import type { TraceWorkerRequest, TraceWorkerResponse } from './trace-rows.ts';

// The trace writer owns traces.db, so flushes, pruning and integrity checks never run on the main thread.
if (!parentPort || typeof workerData !== 'string') throw new Error('The trace writer needs a traces.db path.');
const port = parentPort;
const file = workerData;
const send = (message: TraceWorkerResponse) => port.postMessage(message);
const hourMs = 60 * 60 * 1000;

try {
  const { db, recreated } = await openTraceDb(file);
  pruneTraces(db, { file, now: Date.now() });
  const prune = setInterval(() => {
    try {
      pruneTraces(db, { file, now: Date.now() });
    } catch (error) {
      send({ type: 'failed', reason: error instanceof Error ? error.message.slice(0, 200) : 'prune failed' });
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
      send({ type: 'failed', reason: error instanceof Error ? error.message.slice(0, 200) : 'write failed' });
    }
  });
} catch (error) {
  send({ type: 'failed', reason: error instanceof Error ? error.message.slice(0, 200) : 'open failed' });
}
