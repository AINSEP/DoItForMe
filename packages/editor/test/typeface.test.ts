import assert from 'node:assert/strict';
import { it } from 'node:test';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Typeface } from '../src/word-extensions.ts';

it('reads font, size and color back from a saved span', () => {
  const rule = getSchema([StarterKit, Typeface]).marks['typeface']!.spec.parseDOM![0]!;
  const element = { style: { fontFamily: 'Georgia', fontSize: '18pt', color: 'red' }, getAttribute: () => null };
  assert.equal(rule.tag, 'span[style]');
  assert.deepEqual({ ...rule.getAttrs!(element as never) }, { font: 'Georgia', size: '18pt', color: 'red' });
});
