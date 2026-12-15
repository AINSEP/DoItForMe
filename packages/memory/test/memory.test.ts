import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MemoryEntry, MemoryStorage } from '../src/model.js';
import { createMemory } from '../src/memory.js';

function entry(over: Partial<MemoryEntry> = {}): MemoryEntry {
  return { id: 'm1', text: 'Likes tea', kind: 'preference', conversationId: '', state: 'accepted', pinned: false,
    source: 'user', sourceRunId: null, createdAt: 10, usedAt: null, ...over };
}

function setup(overrides: Partial<MemoryStorage> = {}) {
  const entries = new Map<string, MemoryEntry>();
  const touches: { ids: string[]; at: number }[] = [];
  const lists: Parameters<MemoryStorage['list']>[0][] = [];
  const storage: MemoryStorage = {
    insert: (input) => { entries.set(input.id, input); return 'saved'; },
    getCandidate: ({ id }) => { const item = entries.get(id); return item?.state === 'candidate' ? item : undefined; },
    edit: ({ id }) => entries.has(id) ? 'saved' : 'missing',
    pin: ({ id, pinned }) => { const item = entries.get(id); if (!item) return false; item.pinned = pinned; return true; },
    decide: ({ id, accept }) => {
      if (!entries.has(id)) return false;
      if (accept) entries.set(id, { ...entries.get(id)!, state: 'accepted' });
      else entries.delete(id);
      return true;
    },
    delete: ({ id }) => entries.delete(id),
    list: (input) => { lists.push(input); return [...entries.values()].filter((item) => item.state === input.state).slice(input.offset, input.offset + input.limit); },
    pinned: () => [...entries.values()].filter((item) => item.state === 'accepted' && item.pinned),
    unpinned: () => [...entries.values()].filter((item) => item.state === 'accepted' && !item.pinned),
    touch: (input) => { touches.push(input); },
    ...overrides,
  };
  let sequence = 0;
  const memory = createMemory({ storage, now: () => 1_000, newId: () => `id-${++sequence}` });
  return { memory, entries, touches, lists };
}

test('create stores an accepted user entry', () => {
  const { memory, entries } = setup();
  assert.deepEqual(memory.create({ text: '  Likes tea ', kind: 'preference' }), { id: 'id-1' });
  assert.deepEqual(entries.get('id-1'), entry({ id: 'id-1', text: 'Likes tea', createdAt: 1_000 }));
});

test('create surfaces duplicates and a full candidate pool', () => {
  assert.throws(() => setup({ insert: () => 'duplicate' }).memory.create({ text: 'Likes tea', kind: 'preference' }), /already exists/u);
  assert.throws(() => setup({ insert: () => 'full' }).memory.create({ text: 'Likes tea', kind: 'preference' }), /candidate limit/u);
});

test('propose needs a live run and stages a candidate', () => {
  const { memory, entries } = setup();
  assert.throws(() => memory.propose({ runId: '', draft: { text: 'Likes tea', kind: 'preference' } }), /live run/u);
  assert.deepEqual(memory.propose({ runId: 'run-1', draft: { text: 'Likes tea', kind: 'preference' } }), { status: 'pending', id: 'id-1' });
  assert.deepEqual(entries.get('id-1'), entry({ id: 'id-1', createdAt: 1_000, state: 'candidate', source: 'assistant', sourceRunId: 'run-1' }));
  assert.deepEqual(setup({ insert: () => 'duplicate' }).memory.propose({ runId: 'run-1', draft: { text: 'Likes tea', kind: 'preference' } }),
    { status: 'duplicate' });
});

test('edit saves, reports duplicates and missing entries', () => {
  const { memory } = setup();
  memory.create({ text: 'Likes tea', kind: 'preference' });
  assert.doesNotThrow(() => memory.edit({ id: 'id-1', text: 'Likes coffee', kind: 'preference' }));
  assert.throws(() => memory.edit({ id: 'missing', text: 'New', kind: 'fact' }), /no longer available/u);
  assert.throws(() => setup({ edit: () => 'duplicate' }).memory.edit({ id: 'm1', text: 'New', kind: 'fact' }), /already exists/u);
});

test('decide validates an accepted candidate and refuses missing rows', () => {
  const { memory, entries } = setup();
  entries.set('c1', entry({ id: 'c1', state: 'candidate', source: 'assistant', sourceRunId: 'r' }));
  entries.set('bad', entry({ id: 'bad', text: '', state: 'candidate', source: 'assistant', sourceRunId: 'r' }));
  assert.throws(() => memory.decide({ id: 'missing', accept: true }), /no longer available/u);
  assert.throws(() => memory.decide({ id: 'bad', accept: true }), /Enter memory text/u);
  assert.doesNotThrow(() => memory.decide({ id: 'c1', accept: true }));
  assert.equal(entries.get('c1')?.state, 'accepted');
  assert.throws(() => memory.decide({ id: 'c1', accept: true }), /no longer available/u);
  assert.throws(() => memory.decide({ id: 'gone', accept: false }), /no longer available/u);
});

test('pin and delete require a change', () => {
  const { memory, entries } = setup();
  entries.set('m1', entry());
  assert.doesNotThrow(() => memory.pin({ id: 'm1', pinned: true }));
  assert.throws(() => memory.pin({ id: 'missing', pinned: true }), /no longer available/u);
  assert.doesNotThrow(() => memory.delete({ id: 'm1' }));
  assert.throws(() => memory.delete({ id: 'm1' }), /no longer available/u);
});

test('list pages through results and short-circuits an unmatched query', () => {
  const rows = Array.from({ length: 21 }, (_, i) => entry({ id: `m${i}` }));
  const first = setup({ list: () => rows });
  assert.deepEqual(first.memory.list({ state: 'accepted', query: '', offset: 0 }), { entries: rows.slice(0, 20), nextOffset: 20 });
  const last = setup({ list: () => rows.slice(20) });
  assert.deepEqual(last.memory.list({ state: 'accepted', query: '', offset: 20 }), { entries: rows.slice(20), nextOffset: null });
  const unmatched = setup();
  assert.deepEqual(unmatched.memory.list({ state: 'accepted', query: '!!!', offset: 0 }), { entries: [], nextOffset: null });
  assert.equal(unmatched.lists.length, 0);
});

test('search touches the matched entries', () => {
  const hits = [entry({ id: 'm1' }), entry({ id: 'm2' })];
  const { memory, touches } = setup({ list: () => hits });
  assert.deepEqual(memory.search({ query: 'tea' }), hits);
  assert.deepEqual(touches, [{ ids: ['m1', 'm2'], at: 1_000 }]);
  const none = setup();
  assert.deepEqual(none.memory.search({ query: '!!!' }), []);
  assert.deepEqual(none.touches, []);
});

test('digest merges pinned, relevant and recent entries without duplicates', () => {
  const pinned = entry({ id: 'a', text: 'Pinned', pinned: true });
  const relevant = entry({ id: 'b', text: 'Relevant' });
  const recent = entry({ id: 'c', text: 'Recent' });
  const { memory, touches } = setup({
    pinned: () => [pinned],
    unpinned: ({ match }) => match ? [pinned, relevant] : [relevant, recent],
  });
  const text = memory.digest({ query: 'tea' });
  assert.match(text, /- preference: "Pinned"/u);
  assert.match(text, /- preference: "Relevant"/u);
  assert.match(text, /- preference: "Recent"/u);
  assert.deepEqual(touches, [{ ids: ['a', 'b', 'c'], at: 1_000 }]);
});

test('digest still includes pinned and recent entries without a query match', () => {
  const pinned = entry({ id: 'a', text: 'Pinned', pinned: true });
  const recent = entry({ id: 'c', text: 'Recent' });
  const { memory } = setup({ pinned: () => [pinned], unpinned: ({ match }) => match ? [] : [recent] });
  const text = memory.digest({ query: '!!!' });
  assert.match(text, /"Pinned"/u);
  assert.match(text, /"Recent"/u);
});
