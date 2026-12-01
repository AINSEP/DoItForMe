import { z } from 'zod';

export const dataViewComponentId = 'difm.data-view';

const label = z.string().trim().min(1).max(120);
const body = z.string().trim().min(1).max(1200);
const url = z.url({ protocol: /^https?:$/u }).max(2048);
const title = label.optional();
const chartRow = z.strictObject({ name: label, value: z.number(), comparison: z.number().optional() });
const weatherDay = z.strictObject({
  date: z.iso.date(), name: label, high: z.number(), low: z.number().nullable(),
  conditions: label, rain: z.number().min(0).max(100).nullable(),
});

export const chartBlock = z.strictObject({
  type: z.literal('chart'), title, style: z.enum(['line', 'bar', 'pie']),
  series: label.optional(), comparisonSeries: label.optional(), unit: z.string().max(12).optional(),
  rows: z.array(chartRow).min(1).max(32),
});
export const weatherBlock = z.strictObject({
  type: z.literal('weather'), title, units: z.enum(['F', 'C']), days: z.array(weatherDay).min(1).max(7), source: url,
});
const formField = z.strictObject({ label, kind: z.enum(['text', 'number', 'date', 'checkbox']), value: z.string().max(240).optional() });

export const uiBlock = z.discriminatedUnion('type', [
  chartBlock, weatherBlock,
  z.strictObject({ type: z.literal('card'), title, text: body }),
  z.strictObject({ type: z.literal('list'), title, items: z.array(body).min(1).max(24) }),
  z.strictObject({ type: z.literal('table'), title, columns: z.array(label).min(1).max(8),
    rows: z.array(z.array(z.union([z.string().max(240), z.number(), z.null()])).min(1).max(8)).max(24) }),
  z.strictObject({ type: z.literal('image'), title, alt: label, reference: z.string().regex(/^LIB:[0-9a-f-]{36}$/u) }),
  z.strictObject({ type: z.literal('form'), title, fields: z.array(formField).min(1).max(12) }),
  z.strictObject({ type: z.literal('map'), title, label, url }),
]);

export const dataViewProps = z.strictObject({ title, blocks: z.array(uiBlock).min(1).max(6) });
export const dataViewRoot = dataViewProps.extend({ id: z.literal('root'), component: z.literal(dataViewComponentId) });
