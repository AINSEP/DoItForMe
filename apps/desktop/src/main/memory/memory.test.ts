import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { recallCharacterLimit } from '@difm/memory';
import { test } from 'node:test';
import { createTrashService } from '../composition/bridges/admin-storage.ts';
import { bindMemoryTrash } from '../composition/bridges/admin-trash-workspace.ts';
import { openChatMemory } from '../composition/bridges/chat-adapters.ts';
import { sqliteTransaction } from '../sqlite-client.ts';

function openMemory(db: DatabaseSync) {
  let next = 0;
  return openChatMemory({ db, now: () => next, newId: () => `memory-${++next}`, sqliteTransaction });
}

test('saving NFC-equivalent wording updates the existing memory and preserves its pin', () => {
  using db = new DatabaseSync(':memory:');
  const memory = openMemory(db);
  const kind = 'preference';
  const { id } = memory.create({ kind, text: 'I prefer café tea.' });
  memory.pin({ id, pinned: true });
  const updated = memory.create({ kind, text: 'I prefer   cafe\u0301 tea.' });
  assert.equal(updated.id, id);
  assert.equal(memory.summary().saved, 1);
  const [entry] = memory.search({ query: 'tea' });
  assert.equal(entry?.text, 'I prefer   cafe\u0301 tea.');
  assert.equal(entry?.pinned, true);
});

test('proposals and edits cannot introduce a duplicate in the same kind and scope', () => {
  using db = new DatabaseSync(':memory:');
  const memory = openMemory(db);
  const kind = 'fact';
  const draft = { kind, text: 'Use blue folders.' } as const;
  memory.create(draft);
  const { id } = memory.create({ kind, text: 'Use folders in blue.' });
  assert.deepEqual(memory.propose({ runId: 'test-run', draft: { kind, text: 'Use   blue folders.' } }), { status: 'duplicate' });
  assert.throws(() => memory.edit({ id, kind, text: 'Use blue folders.' }), /equivalent memory/u);
  assert.notEqual(memory.create({ ...draft, conversationId: 'another-thread' }).id, id);
  assert.equal(memory.summary().saved, 3);
  assert.equal(memory.summary().pending, 0);
});

test('directly saving a pending suggestion accepts the same row', () => {
  using db = new DatabaseSync(':memory:');
  const memory = openMemory(db);
  const proposal = memory.propose({ runId: 'test-run', draft: { kind: 'fact', text: 'My desk is green.' } });
  assert.equal(proposal.status, 'pending');
  const saved = memory.create({ kind: 'fact', text: 'My desk is  green.' });
  assert.equal(saved.id, proposal.id);
  assert.equal(memory.summary().saved, 1);
  assert.equal(memory.summary().pending, 0);
});

test('budget usage matches the global digest without marking rows used', () => {
  using db = new DatabaseSync(':memory:');
  const memory = openMemory(db);
  const { id } = memory.create({ kind: 'fact', text: 'This entry comes first.' });
  memory.pin({ id, pinned: true });
  for (let index = 0; index < 9; index += 1) {
    memory.create({ kind: 'fact', text: `Entry ${index} has extra details. ${'example '.repeat(55)}` });
  }
  const global = memory.summary().recall;
  memory.create({ kind: 'fact', text: 'Private chat note', conversationId: 'another-chat' });
  const budget = memory.summary().recall;
  assert.equal(db.prepare('SELECT count(*) AS used FROM memory_entries WHERE used_at IS NOT NULL').get()?.used, 0);
  const digest = memory.digest({ query: '' });
  assert.equal(budget.used, digest.length);
  assert.equal(budget.limit, recallCharacterLimit);
  assert.deepEqual(budget, global);
  assert.ok(digest.length <= budget.limit);
  assert.match(digest.split('\n')[2] ?? '', /This entry comes first\./u);
  assert.doesNotMatch(digest, /Entry 0 has extra details/u);
  assert.equal(memory.search({ query: 'entry 0 extra details' }).length, 1);
});

test('restoring a trashed memory checks for an equivalent entry in its original scope', () => {
  using db = new DatabaseSync(':memory:');
  const memory = openMemory(db);
  const changed = () => {};
  const trash = createTrashService({ db, retention: () => 'never', changed });
  bindMemoryTrash({ db, trash, changed, prepareRestore: memory.prepareRestore });
  const draft = { kind: 'fact', text: 'Use red notebooks.', conversationId: 'project-chat' } as const;
  const original = memory.create(draft);
  trash.move('memory', [original.id], { actor: 'user' });
  const [item] = trash.list();
  assert.ok(item);
  const replacement = memory.create({ ...draft, text: 'Use red  notebooks.' });
  assert.equal(trash.restore([item.id]).failed.length, 1);
  assert.equal(memory.summary().saved, 1);
  memory.delete(replacement);
  memory.create({ ...draft, text: 'USE RED NOTEBOOKS!' });
  assert.deepEqual(trash.restore([item.id]).completed, [item.id]);
  assert.equal(memory.search({ query: 'red notebooks' }).length, 0);
  assert.ok(memory.search({ query: 'red notebooks', conversationId: 'project-chat' }).some(({ id }) => id === original.id));
});

test('manual saves preserve separate memories for punctuation and case differences', () => {
  using db = new DatabaseSync(':memory:');
  const memory = openMemory(db);
  const pairs = [['Use C', 'Use C#'], ['Value -5', 'Value 5'], ['Use 1.5', 'Use 1/5'], ['US policy', 'us policy']];
  for (const [first, second] of pairs) {
    const saved = memory.create({ kind: 'fact', text: first! });
    assert.notEqual(memory.create({ kind: 'fact', text: second! }).id, saved.id);
  }
  assert.equal(memory.summary().saved, pairs.length * 2);
});
