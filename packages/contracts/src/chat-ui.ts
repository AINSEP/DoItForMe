import { z } from 'zod';
import { chatTableRowLimit } from './chat-table.js';
export const chartStyle = z.enum(['line', 'bar', 'area', 'pie', 'donut']);

export const dataViewComponentId = 'difm.data-view';

const label = z.string().trim().min(1).max(120);
const body = z.string().trim().min(1).max(1200);
const url = z.url({ protocol: /^https?$/u }).max(2048);
const title = label.optional();
const link = z.strictObject({ label, url });
const chartRow = z.strictObject({ name: label, value: z.number().nullable(), comparison: z.number().nullable().optional() });
export const chartBlock = z.strictObject({
  type: z.literal('chart'), title, style: chartStyle,
  series: label.optional(), comparisonSeries: label.optional(), unit: z.string().max(12).optional(),
  rows: z.array(chartRow).min(1).max(32),
});
const formField = z.strictObject({ label, kind: z.enum(['text', 'number', 'date', 'checkbox']), value: z.string().max(240).optional() });

export const uiBlock = z.discriminatedUnion('type', [
  chartBlock,
  z.strictObject({ type: z.literal('card'), title, text: body }),
  z.strictObject({ type: z.literal('list'), title, items: z.array(body).min(1).max(24) }),
  z.strictObject({ type: z.literal('table'), title, columns: z.array(label).min(1).max(8),
    rows: z.array(z.array(z.union([z.string().max(240), z.number(), z.null(), link])).min(1).max(8)).max(chatTableRowLimit) }),
  z.strictObject({ type: z.literal('image'), title, alt: label, reference: z.string().regex(/^LIB:[0-9a-f-]{36}$/u) }),
  z.strictObject({ type: z.literal('form'), title, fields: z.array(formField).min(1).max(12) }),
  link.extend({ type: z.enum(['link', 'map']), title }),
]);

export const dataViewProps = z.strictObject({ title, blocks: z.array(uiBlock).min(1).max(6) });
export const dataViewRoot = dataViewProps.extend({ id: z.literal('root'), component: z.literal(dataViewComponentId) });
