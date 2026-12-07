import { chmodSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDesktopDatabase({ userData, name }: { userData: string; name: 'app.db' | 'chats.db' }, { Database = DatabaseSync } = {}) {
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
    return { db, file };
  } catch (error) {
    db.close();
    throw error;
  }
}
