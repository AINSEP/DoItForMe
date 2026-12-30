import { withSyncSqliteTransaction } from '@jini-ai/db/kernel/sqlite';

/** Run synchronous SQLite work, preserving the caller's lock or savepoint semantics. */
export function transaction(db, fn, mode = 'immediate') {
  // SQLite may already have rolled back the whole transaction (for example, ON CONFLICT ROLLBACK).
  return withSyncSqliteTransaction({ db, work: fn }, { mode });
}
