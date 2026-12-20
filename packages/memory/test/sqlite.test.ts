import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import type { MemoryEntry } from '../src/model.js';
import { memorySchemaV1, migrateMemory } from '../src/migration.js';
import { createSqliteMemoryStorage } from '../src/sqlite.js';

function entry(over: Partial<MemoryEntry> = {}): MemoryEntry {
  return { id: 'm1', text: 'Likes tea', kind: 'preference', conversationId: '', state: 'accepted', pinned: false,
    source: 'user', sourceRunId: null, createdAt: 10, usedAt: null, ...over };
}

function openDatabase(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  return db;
}

function setup(t: TestContext) {
  const db = openDatabase(t);
  migrateMemory({ db });
  return { db, storage: createSqliteMemoryStorage({ db }) };
}

test('entries round-trip with boolean pinning and conversation scope', (t) => {
  const { storage } = setup(t);
  assert.equal(storage.insert(entry({ id: 'a', createdAt: 1 })), 'saved');
  assert.equal(storage.insert(entry({ id: 'b', text: 'Shared note', conversationId: 'chat-1', createdAt: 2 })), 'saved');
  assert.equal(storage.insert(entry({ id: 'c', text: 'Other chat', conversationId: 'chat-2', createdAt: 3 })), 'saved');
  assert.deepEqual(storage.list({ state: 'accepted', match: '', limit: 10, offset: 0 }).map(({ id }) => id), ['c', 'b', 'a']);
  assert.deepEqual(storage.list({ state: 'accepted', match: '', limit: 10, offset: 0, conversationId: 'chat-1' }).map(({ id }) => id), ['b', 'a']);
  assert.equal(storage.pin({ id: 'a', pinned: true }), true);
  const [first] = storage.list({ state: 'accepted', match: '', limit: 10, offset: 0 });
  assert.deepEqual([first?.id, first?.pinned], ['a', true]);
});

test('exact duplicates are reported and another conversation is not a duplicate', (t) => {
  const { storage } = setup(t);
  assert.equal(storage.insert(entry({ id: 'a' })), 'saved');
  assert.equal(storage.insert(entry({ id: 'b' })), 'duplicate');
  assert.equal(storage.insert(entry({ id: 'c', conversationId: 'chat-1' })), 'saved');
});

test('edit saves, detects duplicates and missing rows', (t) => {
  const { storage } = setup(t);
  storage.insert(entry({ id: 'a', text: 'One', kind: 'fact' }));
  storage.insert(entry({ id: 'b', text: 'Two', kind: 'fact' }));
  assert.equal(storage.edit({ id: 'a', text: 'Changed', kind: 'fact' }), 'saved');
  assert.equal(storage.edit({ id: 'a', text: 'Two', kind: 'fact' }), 'duplicate');
  assert.equal(storage.edit({ id: 'missing', text: 'New', kind: 'fact' }), 'missing');
});

test('candidates accept, reject, pin only after acceptance and record use', (t) => {
  const { storage } = setup(t);
  const candidate = entry({ id: 'c', state: 'candidate', source: 'assistant', sourceRunId: 'run-1' });
  storage.insert(candidate);
  assert.deepEqual(storage.getCandidate({ id: 'c' }), candidate);
  assert.equal(storage.pin({ id: 'c', pinned: true }), false);
  assert.equal(storage.decide({ id: 'c', accept: true }), true);
  assert.equal(storage.getCandidate({ id: 'c' }), undefined);
  assert.equal(storage.pin({ id: 'c', pinned: true }), true);
  storage.insert(entry({ id: 'd', text: 'Another', state: 'candidate', source: 'assistant', sourceRunId: 'run-1' }));
  assert.equal(storage.decide({ id: 'd', accept: false }), true);
  assert.equal(storage.decide({ id: 'd', accept: false }), false);
  storage.touch({ ids: ['c'], at: 500 });
  assert.equal(storage.list({ state: 'accepted', match: '', limit: 10, offset: 0 })[0]?.usedAt, 500);
  assert.equal(storage.delete({ id: 'c' }), true);
  assert.equal(storage.delete({ id: 'c' }), false);
});

test('full-text match finds accepted text in the index', (t) => {
  const { storage } = setup(t);
  storage.insert(entry({ id: 'a', text: 'Likes coffee', kind: 'preference' }));
  storage.insert(entry({ id: 'b', text: 'Likes tea', kind: 'preference' }));
  assert.deepEqual(storage.list({ state: 'accepted', match: '"coffee"*', limit: 10, offset: 0 }).map(({ id }) => id), ['a']);
  assert.deepEqual(storage.unpinned({ match: '"tea"*', limit: 10, conversationId: '' }).map(({ id }) => id), ['b']);
  assert.deepEqual(storage.pinned({ limit: 10, conversationId: '' }), []);
});

test('migrateMemory upgrades a v1 database and keeps its rows', (t) => {
  const db = openDatabase(t);
  db.exec(memorySchemaV1);
  db.prepare(`INSERT INTO memory_entries (id, text, kind, state, pinned, source, source_run_id, created_at, used_at)
    VALUES ('a', 'Old fact', 'fact', 'accepted', 0, 'user', NULL, 10, NULL)`).run();
  migrateMemory({ db });
  const row = db.prepare('SELECT id, text, conversation_id FROM memory_entries').get() as Record<string, unknown>;
  assert.deepEqual({ ...row }, { id: 'a', text: 'Old fact', conversation_id: '' });
  migrateMemory({ db });
  assert.equal((db.prepare('SELECT count(*) AS n FROM memory_entries').get() as { n: number }).n, 1);
});

for (const outcome of ['success', 'assertion failure'] as const) {
  test(`the SQLite fixture closes after ${outcome}`, (t) => {
    const db = openDatabase(t);
    t.after(() => {
      try {
        assert.equal(db.isOpen, false, 'The SQLite fixture must close its connection.');
      } finally {
        if (db.isOpen) db.close();
      }
    });
    assert.equal(db.isOpen, true);
    if (outcome === 'assertion failure') {
      assert.throws(() => assert.fail('Forced fixture assertion failure.'), { code: 'ERR_ASSERTION' });
    }
  });
}
