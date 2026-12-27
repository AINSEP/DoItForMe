import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { withOwnedKernelTransaction } from '@jini-ai/db/kernel';
import { createSqlFencedOutbox } from '@jini-ai/infra/events/outbox/sql';
import { notificationOutboxTable } from '@jini-ai/infra/notifications';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import type { DesktopNotification } from '@difm/contracts';
import { sqliteClient } from '../../sqlite-client.ts';
import type { OutboxRequest, OutboxResponse } from './notification-outbox-protocol.ts';

if (!parentPort || typeof workerData !== 'string') throw new Error('Notification storage needs a profile database.');
const port = parentPort;
const db = new DatabaseSync(workerData, { timeout: 5000 });
const kernel = sqliteKernel({ source: sqliteClient({ db, file: workerData }) });
const outbox = createSqlFencedOutbox<DesktopNotification>({ kernel, table: notificationOutboxTable, createId: randomUUID,
  runOwnedTransaction: (work) => withOwnedKernelTransaction({ kernel, work }) });

async function reply({ id, ...request }: OutboxRequest): Promise<OutboxResponse> {
  try {
    switch (request.method) {
      case 'claimReady': return { id, result: await outbox.claimReady(request.input) };
      case 'recoverExpired': return { id, result: await outbox.recoverExpired(request.input) };
      case 'beginDispatch': return { id, result: await outbox.beginDispatch(request.input) };
      case 'complete': return { id, result: await outbox.complete(request.input) };
    }
  } catch (error) {
    return { id, error };
  }
}
const cloneFailure = 'Notification storage could not return this result.';

port.on('message', async (request: OutboxRequest) => {
  const response = await reply(request);
  try { port.postMessage(response); }
  catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'DataCloneError') throw error;
    port.postMessage({ id: request.id, error: new Error(cloneFailure) } satisfies OutboxResponse);
  }
});
