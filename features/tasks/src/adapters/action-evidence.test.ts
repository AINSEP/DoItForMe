import assert from 'node:assert/strict';
import { it } from 'node:test';
import { quoteLocation } from '../core/action-evidence.ts';

it('quote location treats regex metacharacters literally across whitespace', () => {
  const literal = '.*+?^${}()|[]\\';
  assert.deepEqual(quoteLocation({
    text: 'distractor\r\n' + literal + '\r\n\tend', quote: literal + ' end', page: null,
  }), { quote: literal + ' end', location: 'Lines 2–3' });
});
