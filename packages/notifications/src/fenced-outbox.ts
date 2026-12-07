import type { FencedOutboxPort } from '@jini-ai/infra/events/outbox';
import { withOwnedKernelTransaction, type KyselyKernel } from '@jini-ai/db/kernel';
import { createSqlFencedOutbox } from '@jini-ai/infra/events/outbox/sql';
import { outboxTable } from './migration.js';
import type { NotificationEvent } from './types.js';

export function createNotificationOutbox<E extends NotificationEvent>({ kernel, newId }: {
  kernel: KyselyKernel<unknown>; newId: () => string;
}): FencedOutboxPort<E> {
  return createSqlFencedOutbox<E>({ kernel, table: outboxTable, createId: newId,
    runOwnedTransaction: (work) => withOwnedKernelTransaction({ kernel, work }) });
}
