import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { createMemory, createSqliteMemoryStorage, migrateMemory } from '../src/index.js';

function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrateMemory({ db });
  let sequence = 0;
  return createMemory({ storage: createSqliteMemoryStorage({ db }), now: () => sequence, newId: () => `memory-${++sequence}` });
}

test('search and recall honor conversation scope after an owner edits a memory', (t) => {
  const memory = fixture(t);
  memory.create({ text: 'Cedar is the shared project', kind: 'fact' });
  const { id } = memory.create({ text: 'Cedar meets Monday', kind: 'fact', conversationId: 'planning' });
  memory.create({ text: 'Cedar meets Monday', kind: 'fact', conversationId: 'support' });
  memory.edit({ id, text: 'Cedar meets Tuesday', kind: 'fact' });
  memory.pin({ id, pinned: true });

  const search = (conversationId: string) => memory.search({ query: 'Ced', conversationId }).map(({ text }) => text);
  assert.deepEqual(search('planning'), ['Cedar meets Tuesday', 'Cedar is the shared project']);
  assert.deepEqual(search('support'), ['Cedar meets Monday', 'Cedar is the shared project']);
  assert.deepEqual(search(''), ['Cedar is the shared project']);
  const digest = memory.digest({ query: 'Tell me about Cedar', conversationId: 'planning' });
  assert.match(digest, /Cedar meets Tuesday/u);
  assert.doesNotMatch(digest, /Cedar meets Monday/u);
  assert.deepEqual(memory.search({ query: 'Monday', conversationId: 'planning' }), []);
});

test('candidate capacity is per run and rejecting a candidate frees a place', (t) => {
  const memory = fixture(t);
  const propose = (runId: string, index: number) =>
    memory.propose({ runId, draft: { kind: 'fact', text: `Cedar policy item ${index}` } });
  const first = propose('run-one', 1);
  assert.equal(first.status, 'pending');
  for (let index = 2; index <= 8; index += 1) assert.equal(propose('run-one', index).status, 'pending');

  assert.throws(() => propose('run-one', 9), /candidate limit/u);
  assert.equal(propose('run-two', 10).status, 'pending');
  assert.deepEqual(memory.search({ query: 'Cedar' }), []);
  memory.decide({ id: first.id, accept: false });
  const replacement = propose('run-one', 9);
  assert.equal(replacement.status, 'pending');
  memory.decide({ id: replacement.id, accept: true });
  assert.deepEqual(memory.search({ query: 'Cedar' }).map(({ id }) => id), [replacement.id]);
});

test('recall stays within the digest budget and marks only included memories as used', (t) => {
  const memory = fixture(t);
  const texts = Array.from({ length: 5 }, (_, index) => `Cedar entry ${index + 1}: ${'x'.repeat(440)}`);
  const ids = texts.map((text) => {
    const { id } = memory.create({ text, kind: 'fact' });
    memory.pin({ id, pinned: true });
    return id;
  });

  const digest = memory.digest({ query: 'Cedar' });
  assert.ok(digest.length <= 2200);
  assert.doesNotMatch(digest, /Cedar entry 1:/u);
  for (const text of texts.slice(1)) assert.ok(digest.includes(text));

  const { entries } = memory.list({ state: 'accepted', query: '', offset: 0 });
  assert.deepEqual(entries.filter(({ usedAt }) => usedAt !== null).map(({ id }) => id), ids.slice(1).reverse());
  assert.equal(entries.find(({ id }) => id === ids[0])?.usedAt, null);
});
