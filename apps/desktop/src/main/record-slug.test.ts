import { strictEqual } from 'node:assert';
import { test } from 'node:test';
import { allocateRecordSlug, recordSlugBase } from '@difm/contracts';

test('record slugs reduce titles to lowercase ASCII words', () => {
  strictEqual(recordSlugBase('  Q3 — Lâunch DÉCK!  ', 'deck'), 'q3-launch-deck');
  strictEqual(recordSlugBase('年度計画', 'deck'), 'untitled-deck');
});

test('record slugs increment past live slugs and aliases in the namespace', () => {
  const reserved = new Set(['q3-launch', 'q3-launch-2', 'untitled-deck']);
  const taken = (slug: string) => reserved.has(slug);
  strictEqual(allocateRecordSlug('Q3 launch', 'deck', taken), 'q3-launch-3');
  strictEqual(allocateRecordSlug(null, 'deck', taken), 'untitled-deck-2');
});
