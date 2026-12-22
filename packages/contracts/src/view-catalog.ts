import { z } from 'zod';
import { documentReference, embeddedTitle, spreadsheetReference } from './embedded-editors.ts';
import { collectionReference, collectionSnapshot } from './records.ts';
import { widgetAction } from './plugin-ui.ts';
import { contributionId, uiVersion } from './plugin-page.ts';
import { externalLink } from './external-link.ts';

export const viewLabel = z.string().trim().min(1).max(120);
export const viewKey = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/u);
export const jsonRecord = z.record(z.string(), z.json());
export const publicViewLink = z.url({ protocol: /^https?$/u }).max(2048)
  .refine((value) => Boolean(externalLink(value)), 'Choose a valid HTTP or HTTPS link without credentials.');
const httpsLink = publicViewLink.refine((value) => externalLink(value)?.protocol === 'https:');
const body = z.string().max(12_000);
const shortText = z.string().max(500);
const calendarDay = z.iso.date();
const alignment = z.enum(['start', 'center', 'stretch']);
const tone = z.enum(['neutral', 'positive', 'warning', 'negative']);
const title = viewLabel.optional();
export const viewAction = z.strictObject({ command: z.enum(['view.setParams', 'link.open', 'record.create', 'effect.simulate']), args: jsonRecord });
export const viewCell = z.union([shortText, z.number(), z.boolean(), z.null()]);
export const maxViewTableRows = 500;
import { chartStyle } from './chat-ui.ts';
export { chartStyle };
export const viewChart = z.strictObject({
  style: chartStyle, title, series: title, comparisonSeries: title,
  unit: z.string().max(12).optional(),
  rows: z.array(z.strictObject({ name: viewLabel, value: z.number().nullable(), comparison: z.number().nullable().optional() })).min(1).max(100),
});
export function circularChart(style: z.infer<typeof chartStyle>) {
  return style === 'pie' || style === 'donut';
}

export function validSlices(rows: { value: number | null }[]) {
  const values = rows.map(({ value }) => value ?? 0);
  const total = values.reduce((sum, value) => sum + value, 0);
  return values.every((value) => value >= 0) && total > 0 && Number.isFinite(total);
}

const entry = z.strictObject({ date: calendarDay, label: viewLabel, detail: shortText.optional() });
const formFields = z.array(z.strictObject({
  name: viewKey, label: viewLabel, kind: z.enum(['text', 'number', 'date', 'time', 'checkbox', 'select']),
  value: z.union([shortText, z.number(), z.boolean()]).optional(), required: z.boolean().optional(),
  options: z.array(viewLabel).min(1).max(30).optional(),
})).min(1).max(24).refine((fields) => new Set(fields.map(({ name }) => name)).size === fields.length, 'Field names must be unique.')
  .refine((fields) => fields.every(({ kind, options }) => kind !== 'select' || Boolean(options?.length)), 'Select fields need options.');
const widgetResource = z.discriminatedUnion('mimeType', [
  z.strictObject({ uri: z.string().regex(/^ui:\/\//u).max(2048), mimeType: z.literal('text/html'), text: z.string().max(48_000) }),
  z.strictObject({ uri: z.string().regex(/^ui:\/\//u).max(2048), mimeType: z.literal('text/uri-list'), text: httpsLink }),
]);

export const viewCatalog = {
  Stack: z.strictObject({ direction: z.enum(['vertical', 'horizontal']).optional(), align: alignment.optional() }),
  Grid: z.strictObject({ columns: z.number().int().min(1).max(6) }),
  Tabs: z.strictObject({}),
  Card: z.strictObject({ title, text: shortText.optional() }),
  Stat: z.strictObject({ label: viewLabel, value: z.union([shortText, z.number()]), unit: shortText.optional(), detail: shortText.optional() }),
  Markdown: z.strictObject({ text: body }),
  Image: z.strictObject({ reference: z.string().regex(/^LIB:[0-9a-f-]{36}$/u), alt: viewLabel }),
  DataTable: z.strictObject({ title, columns: z.array(viewLabel).min(1).max(20),
    rows: z.array(z.array(viewCell).min(1).max(20)).max(maxViewTableRows), editable: z.boolean().optional(), onChange: viewAction.optional() }),
  Chart: viewChart,
  SlideDeck: z.strictObject({ deckId: z.uuid() }),
  List: z.strictObject({ items: z.array(shortText).max(100), ordered: z.boolean().optional() }),
  Checklist: z.strictObject({ items: z.array(z.strictObject({ label: viewLabel, checked: z.boolean() })).max(100),
    onChange: viewAction.optional() }),
  Collection: z.strictObject({ collection: collectionReference, data: collectionSnapshot.optional(), title }),
  Spreadsheet: z.strictObject({ title: embeddedTitle, reference: spreadsheetReference.optional() }),
  Document: z.strictObject({ title: embeddedTitle, reference: documentReference.optional() }),
  Form: z.strictObject({ fields: formFields, submitLabel: title, action: viewAction }),
  DateTime: z.strictObject({ value: z.union([calendarDay, z.iso.datetime({ offset: true }), z.iso.time()]),
    format: z.enum(['date', 'time', 'datetime']).optional(), label: title }),
  Timeline: z.strictObject({ entries: z.array(entry).max(150) }),
  Calendar: z.strictObject({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/u), entries: z.array(entry).max(150) }),
  Badge: z.strictObject({ label: viewLabel, tone: tone.optional() }),
  Button: z.strictObject({ label: viewLabel, action: viewAction }),
  Diff: z.strictObject({ before: body, after: body, title }),
  Widget: z.strictObject({ widget: contributionId, version: uiVersion, config: jsonRecord,
    events: z.record(viewKey, widgetAction).optional() }),
  McpUi: z.strictObject({ title: viewLabel, resource: widgetResource, height: z.number().int().min(120).max(650).optional() }),
};

export const componentName = z.enum(Object.keys(viewCatalog) as [keyof typeof viewCatalog, ...(keyof typeof viewCatalog)[]]);
export type ViewComponent = z.infer<typeof componentName>;
export type CatalogProps<K extends ViewComponent> = z.infer<(typeof viewCatalog)[K]>;
export function componentSlots(component: ViewComponent): Record<string, z.ZodType> {
  return viewCatalog[component].shape;
}
export const viewContainers = new Set<ViewComponent>(['Stack', 'Grid', 'Tabs', 'Card']);
