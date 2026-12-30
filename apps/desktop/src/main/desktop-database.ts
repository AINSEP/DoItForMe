import { chmodSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { observeNativeSqlite, type NativeSqliteObservability } from '@jini-ai/core/contracts/storage';

export type DatabaseDiagnostics = { queryObservability?: NativeSqliteObservability };

const nativeHandles = new WeakMap<DatabaseSync, DatabaseSync>();

/** Node's online backup accepts only the connection itself, never an observed wrapper of it. */
export const nativeDatabase = (db: DatabaseSync) => nativeHandles.get(db) ?? db;

/** Time each query when trace recording is on. Without recording this is the same connection. */
function timedQueries(db: DatabaseSync, observability?: NativeSqliteObservability) {
  if (!observability) return db;
  // Only these names may label a query. A table created later in this launch is timed without one.
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map((row) => String(row['name']));
  // Jini types another driver's connection; it only calls prepare and statement methods on this one.
  const source = db as unknown as Parameters<typeof observeNativeSqlite>[0]['db'];
  const observed = observeNativeSqlite({ db: source, tables }, { observability }) as unknown as DatabaseSync;
  nativeHandles.set(observed, db);
  return observed;
}

export function openDesktopDatabase({ userData, name }: { userData: string; name: 'app.db' | 'chats.db' },
  { Database = DatabaseSync, diagnostics }: { Database?: typeof DatabaseSync; diagnostics?: DatabaseDiagnostics } = {}) {
  mkdirSync(userData, { recursive: true, mode: 0o700 });
  const file = path.join(userData, name);
  const db = new Database(file);
  try {
    if (process.platform !== 'win32') chmodSync(file, 0o600);
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
    if (name === 'app.db') {
      // Readers need not contend with the outbox writer. Keep the remaining synchronous write wait short.
      if (db.prepare('PRAGMA journal_mode').get()?.['journal_mode'] !== 'wal') db.exec('PRAGMA journal_mode = WAL');
      db.exec('PRAGMA busy_timeout = 250');
    }
    return { db: timedQueries(db, diagnostics?.queryObservability), file };
  } catch (error) {
    db.close();
    throw error;
  }
}
