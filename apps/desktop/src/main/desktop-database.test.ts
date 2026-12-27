import { deepStrictEqual, match, ok, strictEqual } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import type { NativeSqliteObservability } from '@jini-ai/core/contracts/storage';
import { openDesktopDatabase } from './desktop-database.ts';
import { sqliteClient, sqliteTransaction } from './sqlite-client.ts';

function workFolder(t: TestContext) {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-database-'));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  return userData;
}

function recorder() {
  type QueryResult = Parameters<ReturnType<NativeSqliteObservability['trackDbQuery']>['end']>[0];
  const seen: QueryResult[] = [];
  const observability: NativeSqliteObservability = { trackDbQuery: () => ({
    run: <T>(work: () => T) => work(), end: (result) => { seen.push(result); },
  }) };
  return { seen, observability };
}

test('without trace recording the app database is the connection itself', (t) => {
  class Probe extends DatabaseSync {}
  const { db } = openDesktopDatabase({ userData: workFolder(t), name: 'app.db' }, { Database: Probe });
  try { ok(db instanceof Probe && db.prepare === Probe.prototype.prepare); } finally { db.close(); }
});

test('recorded queries name the operation and table, never values', async (t) => {
  const userData = workFolder(t);
  const first = openDesktopDatabase({ userData, name: 'app.db' });
  first.db.exec('CREATE TABLE notes (body TEXT)');
  first.db.close();
  const { seen, observability } = recorder();
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics: { queryObservability: observability } });
  try {
    const insert = db.prepare('INSERT INTO notes VALUES (?)');
    sqliteTransaction({ db, work: () => { insert.run('private words'); } });
    strictEqual(db.isTransaction, false);
    strictEqual(db.prepare('SELECT body FROM notes WHERE body = ?').get('private words')?.['body'], 'private words');
    deepStrictEqual(seen.map(({ operation, table }) => ({ operation, table })),
      [{ operation: 'insert', table: 'notes' }, { operation: 'select', table: 'notes' }]);
    for (const { shape } of seen) match(shape ?? '', /^[a-f0-9]{16}$/u);
    ok(!JSON.stringify(seen).includes('private'));
    const copy = path.join(userData, 'copy.db');
    await sqliteClient({ db, file }).backup(copy);
    const restored = new DatabaseSync(copy, { readOnly: true });
    try { strictEqual(restored.prepare('SELECT count(*) AS n FROM notes').get()?.['n'], 1); } finally { restored.close(); }
  } finally { db.close(); }
});
