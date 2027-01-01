import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createTrashService, registerTrashTable } from '@difm/admin/adapters';
import { createLibrary } from '@difm/library-media';
import { bindLibraryTrash, createSqliteLibraryRepository } from '@difm/library-media/adapters';
import { sqliteClient } from './sqlite-client.ts';

test('a purge audit survives without pinning the blob, but another Library item keeps it', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const repository = createSqliteLibraryRepository({ db: sqliteClient({ db, file: ':memory:' }) });
  db.exec('CREATE TABLE desktop_library_documents (id TEXT)');
  const removed: string[] = [];
  const changed = () => {};
  const library = createLibrary({ repository, changed, newId: () => '', now: () => '', cleanupFailed: assert.fail,
    blobs: { remove: async ({ sha256 }) => { removed.push(sha256); } } });
  const trash = createTrashService({ db, retention: () => 30, changed });
  const cleanup = bindLibraryTrash({ db, library, changed,
    register: (options) => registerTrashTable(trash, 'library', db, 'library_items', options) });
  const sha256 = 'a'.repeat(64);
  repository.insert({ entries: ['first', 'second'].map((id) => ({ item: {
    id, name: id, sha256, size: 1, mime: 'image/png', kind: 'image', tags: [], source: 'import', created: 'now', shared: false,
  } })) });
  for (const id of ['first', 'second']) {
    trash.move('library', [id], { actor: 'agent', operationId: sha256 });
    const entry = trash.idFor('library', id)!;
    assert.deepEqual(trash.purge([entry]).completed, [entry]);
    await cleanup();
    assert.ok(trash.audit(entry));
    assert.deepEqual(removed, id === 'first' ? [] : [sha256]);
  }
});
