import { z } from 'zod';
import { chartStyle } from './chat-ui.ts';

const pieChartComponentId = 'recharts.pie-chart';
const viewLabel = z.string().trim().min(1).max(120);
const title = viewLabel.optional();
const viewChart = z.strictObject({
  style: chartStyle, title, series: title, comparisonSeries: title,
  unit: z.string().max(12).optional(),
  rows: z.array(z.strictObject({ name: viewLabel, value: z.number().nullable(), comparison: z.number().nullable().optional() })).min(1).max(100),
});
function circularChart(style: z.infer<typeof chartStyle>) {
  return style === 'pie' || style === 'donut';
}

function validSlices(rows: { value: number | null }[]) {
  const values = rows.map(({ value }) => value ?? 0);
  const total = values.reduce((sum, value) => sum + value, 0);
  return values.every((value) => value >= 0) && total > 0 && Number.isFinite(total);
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
export type ChartNotes = { name?: string; description?: string; notes?: string };
export type SavedChart = { id: string; spec: ChartSpec; revision?: string; viewId?: string } & ChartNotes;
const chartName = z.string().trim().min(1).max(120);
const chartDetails = {
  description: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(4000).optional(),
};
export const chartChanges = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('rename'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('duplicate'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('pin'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('trash'), id: z.uuid() }),
  z.strictObject({ action: z.literal('restore'), id: z.uuid() }),
  z.strictObject({ action: z.literal('update'), id: z.uuid(), revision: z.string().max(64), chart: viewChart }),
  z.strictObject({ action: z.literal('edit'), id: z.uuid(), name: chartName, ...chartDetails }),
]);
export type ChartChange = z.infer<typeof chartChanges>;

export function chartData(spec: ChartSpec): z.infer<typeof viewChart> {
  if ('chart' in spec) return spec.chart;
  const { title, data } = spec.components[0];
  return { style: 'pie', title, rows: data };
}

/** The name the Saved charts list shows: a chart with no name or title is known by its row names. */
export function chartLabel({ name, spec }: Pick<SavedChart, 'name' | 'spec'>): string {
  const { title, rows } = chartData(spec);
  return name ?? title ?? rows.map((row) => row.name).join(', ');
}

/** Canvas cells. One cell is a fixed square on the board grid. */
const cell = z.int().min(0).max(500);
const width = z.int().min(4).max(24);
const height = z.int().min(3).max(16);
export const canvasPlace = { x: cell.optional(), y: cell.optional(), w: width.optional(), h: height.optional() };
export const canvasAdd = z.strictObject({ spec: chartSpec, ...canvasPlace });
export const canvasMove = z.strictObject({ id: z.uuid(), x: cell, y: cell, w: width.optional(), h: height.optional() });
export const canvasCardId = z.strictObject({ id: z.uuid() });
export const chartSaveInput = z.strictObject({ cardId: z.uuid(), name: chartName, ...chartDetails });
export const chartSearchInput = z.strictObject({ query: z.string().trim().max(200).optional(), limit: z.int().min(1).max(100).optional() });
export const chartOpenInput = z.strictObject({ id: z.uuid(), x: cell.optional(), y: cell.optional() });
export type CanvasAdd = z.infer<typeof canvasAdd>;
export type CanvasMove = z.infer<typeof canvasMove>;
export type ChartSave = z.infer<typeof chartSaveInput>;
export type ChartSearch = z.infer<typeof chartSearchInput>;
export type ChartOpen = z.infer<typeof chartOpenInput>;
export type CanvasCard = { id: string; spec: ChartSpec; x: number; y: number; w: number; h: number; savedId?: string };
