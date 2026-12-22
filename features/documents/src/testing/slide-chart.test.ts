import assert from 'node:assert/strict';
import test from 'node:test';
import { pointsFrom } from '../core/slide-chart.js';

const chart = (values: string[]) => pointsFrom({
  rows: values.length, columns: 2,
  cells: values.map((value, row) => ({ row, column: 1, value })),
} as unknown as Parameters<typeof pointsFrom>[0], {
  range: `A1:B${values.length}`, headers: false,
} as Parameters<typeof pointsFrom>[1]);

test('chart values accept currency, grouped and percent text', () => {
  assert.deepEqual(chart(['$1,234', '12%', '-€5.50', '7']).points.map(({ value }) => value), [1234, 12, -5.5, 7]);
});

test('chart values still refuse text that is not one number', () => {
  for (const value of ['1,23', '$12%', 'about 5']) assert.throws(() => chart([value]), /must be a number/u);
});
