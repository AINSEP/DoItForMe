import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';

export function sqliteTransaction<T>({ db, work }: { db: DatabaseSync; work: () => T }) {
  return transaction(db, work);
}
