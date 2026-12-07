import { z } from 'zod';
import { chartStyle } from './chat-ui.ts';

const pieChartComponentId = 'recharts.pie-chart';
const viewLabel = z.string().trim().min(1).max(120);
const title = viewLabel.optional();
const viewChart = z.strictObject({
  style: chartStyle, title, series: title, comparisonSeries: title,
  unit: z.string().max(12).optional(),
  rows: z.array(z.strictObject({ name: viewLabel, value: z.number(), comparison: z.number().optional() })).min(1).max(100),
});
function circularChart(style: z.infer<typeof chartStyle>) {
  return style === 'pie' || style === 'donut';
}

function validSlices(rows: { value: number }[]) {
  const total = rows.reduce((sum, { value }) => sum + value, 0);
  return rows.every(({ value }) => value >= 0) && total > 0 && Number.isFinite(total);
}

const legacyChart = z.strictObject({ components: z.tuple([z.strictObject({
  id: z.literal('root'), component: z.literal(pieChartComponentId),
  title: z.string().trim().min(1).max(120).optional(),
  data: z.array(z.strictObject({ name: z.string().trim().min(1).max(80), value: z.number().nonnegative() })).min(1).max(24),
})]) });

export const chartSpec = z.union([legacyChart, z.strictObject({ chart: viewChart })])
  .refine((spec) => {
    const { style, rows } = chartData(spec);
    return !circularChart(style) || validSlices(rows);
  }, 'Pie and donut charts need nonnegative values and a finite, positive total.');

export type ChartSpec = z.infer<typeof legacyChart> | { chart: z.infer<typeof viewChart> };
export type SavedChart = { id: string; spec: ChartSpec; viewId?: string };
export const chartChanges = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('rename'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('duplicate'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('pin'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('trash'), id: z.uuid() }),
  z.strictObject({ action: z.literal('restore'), id: z.uuid() }),
]);
export type ChartChange = z.infer<typeof chartChanges>;

export function chartData(spec: ChartSpec): z.infer<typeof viewChart> {
  if ('chart' in spec) return spec.chart;
  const { title, data } = spec.components[0];
  return { style: 'pie', title, rows: data };
}
