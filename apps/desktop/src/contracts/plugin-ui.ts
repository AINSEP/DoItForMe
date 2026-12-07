import { uiCommand as command, uiContribution as contribution, contributionId, dataSchema, uiDataField as field, uiAssetPath as file, uiKey as key, pluginPageDefinition, type CatalogEntry, type PluginPageEntry } from '@difm/contracts';
export { contributionId, dataSchema, uiVersion, type PluginPageClient, type PluginPageDefinition, type PluginPageEntry } from '@difm/contracts';
import { z } from 'zod';
import { collectionSchema } from './records.ts';
import type { ViewDraft } from './views.ts';

const widget = contribution.extend({
  runtime: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('sandbox'), entry: file, sha256: z.hash('sha256') }),
    z.strictObject({ kind: z.literal('native'), rendererKey: key, artifactDigest: z.hash('sha256') }),
  ]),
  propsSchema: dataSchema, bindingSlots: z.record(field, dataSchema),
  events: z.record(field, z.strictObject({ payload: dataSchema, commands: z.array(command).max(8) })),
  contexts: z.array(z.enum(['page', 'chat'])).min(1).max(2),
  capabilities: z.array(key).max(8).default([]),
});

const template = contribution.extend({
  viewSpec: file, collections: z.array(collectionSchema).max(8).default([]).refine((items) => new Set(items.map(({ id }) => id)).size === items.length, 'Collection IDs must be unique.'), skills: z.array(file).max(8).default([]),
});

export const pluginUi = z.strictObject({
  version: z.literal(1), widgets: z.array(widget).max(32).default([]),
  templates: z.array(template).max(32).default([]), pages: z.array(pluginPageDefinition).max(32).default([]),
}).superRefine((ui, context) => {
  const entries = [...ui.widgets, ...ui.templates, ...ui.pages];
  if (new Set(entries.map(({ id }) => id)).size !== entries.length) {
    context.addIssue({ code: 'custom', message: 'UI contribution IDs must be unique.' });
  }
  if (new Set(ui.pages.map(({ routeKey }) => routeKey)).size !== ui.pages.length) {
    context.addIssue({ code: 'custom', message: 'Plugin page routes must be unique.' });
  }
});
export type PluginUi = z.output<typeof pluginUi>;
export type WidgetDefinition = PluginUi['widgets'][number];
export type TemplateDefinition = PluginUi['templates'][number];

export type WidgetEntry = CatalogEntry<WidgetDefinition>;
export type TemplateEntry = CatalogEntry<TemplateDefinition>;
export type CatalogMatch = (TemplateEntry & { kind: 'template' }) | (PluginPageEntry & { kind: 'page' });
export type TemplateReview = { token: string; entry: TemplateEntry; blockers: string[]; components: string[]; preview: ViewDraft };
export type WidgetMount = Pick<WidgetDefinition, 'title' | 'propsSchema' | 'bindingSlots' | 'events'> & { token: string };
export const widgetFramePath = '/__difm_widget/';
export const widgetFrameScheme = 'difm-widget';
export const catalogSearch = z.strictObject({ query: z.string().max(160).optional() });
export const templateSelection = z.strictObject({ contribution: contributionId });
export const widgetAction = z.strictObject({
  command: z.literal('view.setParams'), args: z.record(z.string(), z.json()),
});
