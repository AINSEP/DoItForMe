import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';

export function sqliteTransaction({ db, work }: { db: DatabaseSync; work: () => void }) {
  transaction(db, work);
}
