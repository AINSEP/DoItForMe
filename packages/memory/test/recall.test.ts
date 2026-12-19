import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MemoryEntry } from '../src/model.js';
import { memoryMatch, renderDigest } from '../src/recall.js';

function entry(over: Partial<MemoryEntry> = {}): MemoryEntry {
  return { id: 'm1', text: 'Likes tea', kind: 'preference', conversationId: '', state: 'accepted', pinned: false,
    source: 'user', sourceRunId: null, createdAt: 1, usedAt: null, ...over };
}

test('search terms are lowercased, deduplicated and joined as AND prefixes', () => {
  assert.equal(memoryMatch({ query: 'Coffee Oat-Milk', mode: 'search' }), '"coffee"* AND "oat"* AND "milk"*');
  assert.equal(memoryMatch({ query: 'the THE cat', mode: 'search' }), '"the"* AND "cat"*');
  assert.equal(memoryMatch({ query: '!!! ???', mode: 'search' }), '');
});

test('recall drops filler words, keeps the last thirty terms and joins as OR', () => {
  assert.equal(memoryMatch({ query: 'Please remember the milk and the eggs', mode: 'recall' }), '"remember" OR "milk" OR "eggs"');
  const many = Array.from({ length: 31 }, (_, i) => `w${i}`).join(' ');
  assert.equal(memoryMatch({ query: many, mode: 'recall' }), Array.from({ length: 12 }, (_, i) => `"w${i + 1}"`).join(' OR '));
});

test('digest renders at most eight entries and lists their ids', () => {
  const entries = Array.from({ length: 9 }, (_, i) => entry({ id: `m${i}`, text: `Fact ${i}` }));
  const { text, ids } = renderDigest({ entries });
  assert.deepEqual(ids, ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);
  assert.match(text, /^## Accepted memory/u);
  assert.match(text, /- preference: "Fact 0"/u);
  assert.doesNotMatch(text, /Fact 8/u);
});

test('an empty digest is blank and oversized entries are skipped', () => {
  assert.deepEqual(renderDigest({ entries: [] }), { text: '', ids: [] });
  assert.deepEqual(renderDigest({ entries: [entry({ id: 'big', text: 'x'.repeat(2_200) })] }), { text: '', ids: [] });
  const { text, ids } = renderDigest({ entries: [entry({ id: 'big', text: 'x'.repeat(2_200) }), entry({ id: 'small', text: 'Fine' })] });
  assert.deepEqual(ids, ['small']);
  assert.match(text, /- preference: "Fine"/u);
});
