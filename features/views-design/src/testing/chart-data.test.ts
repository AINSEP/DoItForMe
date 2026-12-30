import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chartBlock, chartSpec, viewCatalog } from '@difm/contracts';
import { chartFromForm, type Chart } from '../react/playground/data.ts';

const library = () => Promise.resolve({ items: [], more: false });
function fromPaste(paste: string, style: Chart['style'] = 'line') {
  const form = new FormData();
  for (const [name, value] of Object.entries({ paste, style, title: 'Spend', headers: 'on' })) form.set(name, value);
  return chartFromForm('paste', form, { library } as unknown as Parameters<typeof chartFromForm>[2]);
}

test('A blank day leaves a gap instead of refusing the chart', async () => {
  const { rows } = await fromPaste('Day,Spend\nMon,4\nTue,\nWed,6');
  assert.deepEqual(rows, [{ name: 'Mon', value: 4 }, { name: 'Tue', value: null }, { name: 'Wed', value: 6 }]);
});

test('Text in a value column and a column with no numbers are still refused', async () => {
  await assert.rejects(fromPaste('Day,Spend\nMon,4\nTue,lots'), /number in every value column/u);
  await assert.rejects(fromPaste('Day,Spend\nMon,\nTue,'), /number in every value column/u);
});

test('Every chart the assistant can send accepts a missing value', () => {
  const chart = { style: 'line' as const, rows: [{ name: 'Mon', value: 4, comparison: null }, { name: 'Tue', value: null }] };
  assert.deepEqual(chartBlock.parse({ type: 'chart', ...chart }).rows, chart.rows);
  assert.deepEqual(viewCatalog.Chart.parse(chart).rows, chart.rows);
  assert.deepEqual(chartSpec.parse({ chart }), { chart });
});

test('A pie skips a missing slice but still needs a positive total', () => {
  const pie = (values: (number | null)[]) => chartSpec.safeParse({ chart: { style: 'pie',
    rows: values.map((value, index) => ({ name: `Slice ${index}`, value })) } }).success;
  assert.equal(pie([4, null]), true);
  assert.equal(pie([null, null]), false);
  assert.equal(pie([4, -1]), false);
});
