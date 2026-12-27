import assert from 'node:assert/strict';
import { it } from 'node:test';
import { cleanDocument, readDocument } from './embedded-documents.ts';

it('refuses a document over 4,000,000 characters', () => {
  assert.throws(() => cleanDocument('x'.repeat(4_000_001)), /exceeds the supported size/u);
});

it('cuts what doc.read returns and says that it did', () => {
  const long = readDocument({ kind: 'Document', html: `<p>${'x'.repeat(40_001)}</p>` });
  assert.deepEqual([long.text.length, long.truncated], [40_000, true]);
  assert.equal(readDocument({ kind: 'Document', html: '<p>Short</p>' }).truncated, false);
});
