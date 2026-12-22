import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectTurnGuidance } from './composition/turn-guidance.ts';

test('the assistant is steered from a copy-only form to a sheet for calculators', () => {
  const guidance = collectTurnGuidance();
  assert.match(guidance.views, /For a calculator.*do not draw a form.*Spreadsheet component.*sheet\.set_range/u);
  assert.match(guidance.data, /form block only collects values and never calculates/u);
});
