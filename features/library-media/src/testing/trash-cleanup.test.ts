import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { bindLibraryTrash } from '../adapters/trash.js';

test('a failed Library blob cleanup does not block other purged files', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE library_items (id TEXT, sha256 TEXT, source TEXT);
    CREATE TABLE desktop_library_documents (id TEXT);
    INSERT INTO library_items VALUES ('first', 'blocked', 'import'), ('second', 'available', 'import');
  `);
  let purge!: (id: string) => void;
  let blocked = true;
  const failure = new Error('Blob temporarily unavailable');
  const removed: string[] = [];
  const cleanup = bindLibraryTrash({
    db, changed: () => {},
    register: ({ beforePurge }) => { purge = beforePurge; },
    library: { cleanUnreferenced: async ({ sha256 }) => {
      if (sha256 === 'blocked' && blocked) throw failure;
      removed.push(sha256);
    } },
  });
  purge('first');
  purge('second');
  db.exec('DELETE FROM library_items');

  await assert.rejects(cleanup(), (error) => error === failure);
  assert.deepEqual(removed, ['available']);
  blocked = false;
  await cleanup();
  assert.deepEqual(removed, ['available', 'blocked']);
});
