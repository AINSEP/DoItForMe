import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { bindOfficeCatalog } from '@difm/notes-office/adapters';

const id = '3f0c9a4e-2b1d-4c8e-9a57-6d2f4b1e8c90';

test('a note saved since start-up opens by its ID before any list has been read', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE notes (id TEXT, title TEXT, updated_at INTEGER); CREATE TABLE desktop_library_documents (id TEXT, title TEXT, body TEXT)');
  const catalog = bindOfficeCatalog({ db, changed: () => {} } as unknown as Parameters<typeof bindOfficeCatalog>[0]);
  // "Save note" writes only the note, then goes to its page.
  db.prepare('INSERT INTO notes VALUES (?, ?, 5)').run(id, 'Saved from the Library');
  const item = catalog.find(id);
  assert.ok(item, 'the page for the saved note has no item');
  assert.deepEqual([item.title, item.kind, item.quickNote, item.reference], ['Saved from the Library', 'Document', true, `NOTE:${id}`]);
  assert.equal(catalog.get(id).id, id);
  assert.equal(catalog.find('8a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d'), undefined);
});
