import assert from 'node:assert/strict';
import { it } from 'node:test';
import { english } from '../src/toolbar.tsx';

const template = '{name}/{missing}/{empty}/{{name}}/{missing-key}';
const vars = Object.freeze({ name: '$&', empty: '', missing: null }) as unknown as Record<string, string>;
const interpolated = '$&/{missing}//{$&}/{missing-key}';

it('editor fallback interpolation preserves missing placeholders and numeric zero', () => {
  assert.equal(english(template, vars), interpolated);
  assert.equal(english('{toString}/{missing}'), '{toString}/{missing}');
  assert.equal(english('{count}', { count: 0 }), '0');
});
