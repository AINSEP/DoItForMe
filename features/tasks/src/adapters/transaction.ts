import type { DatabaseSync } from 'node:sqlite';

export function sqliteTransaction({ db, work }: { db: DatabaseSync; work: () => void }) {
  db.exec('BEGIN IMMEDIATE');
  try {
    work();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
