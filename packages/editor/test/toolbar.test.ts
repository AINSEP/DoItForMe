import assert from 'node:assert/strict';
import { it } from 'node:test';
import { english } from '../src/toolbar.tsx';
import { menuShift } from '../src/tool-primitives.tsx';

const template = '{name}/{missing}/{empty}/{{name}}/{missing-key}';
const vars = Object.freeze({ name: '$&', empty: '', missing: null }) as unknown as Record<string, string>;
const interpolated = '$&/{missing}//{$&}/{missing-key}';

it('editor fallback interpolation preserves missing placeholders and numeric zero', () => {
  assert.equal(english(template, vars), interpolated);
  assert.equal(english('{toString}/{missing}'), '{toString}/{missing}');
  assert.equal(english('{count}', { count: 0 }), '0');
});

it('menu panels are moved back inside the window from either edge', () => {
  assert.equal(menuShift({ left: 20, right: 220, width: 400 }), 0);
  assert.equal(menuShift({ left: 300, right: 500, width: 400 }), -108);
  assert.equal(menuShift({ left: -50, right: 150, width: 400 }), 58);
  assert.equal(menuShift({ left: 100, right: 600, width: 400 }), -92);
});
