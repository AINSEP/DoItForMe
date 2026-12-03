import { z } from 'zod';
import { collectionSchema } from './records.ts';
import type { ViewDraft } from './views.ts';

const key = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);
export const uiVersion = z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/u);
export const contributionId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}\/[a-z][a-z0-9-]{0,63}$/u)
  .meta({ examples: ['example/template'] });
const text = z.string().trim().min(1).max(120);
const file = z.string().max(200).regex(/^(?:[\w-]+\/)*[\w-]+\.[\w.]+$/u);
const command = z.strictObject({ id: z.string().max(100), version: uiVersion, scope: z.enum(['read', 'local-write', 'external']) });
const requirement = z.strictObject({ kind: z.enum(['widget', 'connection', 'command']), id: z.string().max(150), version: uiVersion.optional() });
const contribution = z.strictObject({
  id: key, version: uiVersion, title: text, description: z.string().max(500),
  tags: z.array(text).max(16), requires: z.array(requirement).max(20).default([]),
  previewAsset: file.optional(), minHostApi: z.number().int().positive().default(1),
});

// The portable data schema supports bounded JSON values and has no external references.
type DataSchema = {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null';
  properties?: Record<string, DataSchema>; required?: string[]; items?: DataSchema; maxItems?: number; maxLength?: number;
};
const field = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/u);
export const dataSchema: z.ZodType<DataSchema> = z.strictObject({
  type: z.enum(['string', 'number', 'boolean', 'array', 'object', 'null']),
  get properties() { return z.record(field, dataSchema).optional(); },
  required: z.array(field).max(64).optional(),
  get items() { return dataSchema.optional(); },
  maxItems: z.number().int().min(0).max(250).optional(),
  maxLength: z.number().int().min(0).max(12_000).optional(),
});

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

const page = contribution.extend({
  rendererKey: key, artifact: file.optional(), artifactDigest: z.hash('sha256').optional(), routeKey: key,
  nav: z.strictObject({ label: text, order: z.number().int().min(0).max(1000) }),
  requiresPermissions: z.array(key).max(20), commands: z.array(command).max(24), configuration: dataSchema.optional(),
  hostContract: z.literal(1), stub: z.literal(true).optional(),
}).refine(({ stub, artifactDigest }) => stub || artifactDigest, 'Declare the reviewed artifact digest.');
export const pluginUi = z.strictObject({
  version: z.literal(1), widgets: z.array(widget).max(32).default([]),
  templates: z.array(template).max(32).default([]), pages: z.array(page).max(32).default([]),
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
export type PluginPageDefinition = PluginUi['pages'][number];

// The host supplies this client to an admitted page through its isolated command channel.
export interface PluginPageClient<Commands extends Record<string, { input: unknown; output: unknown }>> {
  invoke<Key extends keyof Commands & string>(id: Key, input: Commands[Key]['input']): Promise<Commands[Key]['output']>;
}

type CatalogEntry<T> = T & {
  qualifiedId: string; pluginId: string; publisher: string; packageVersion: string; enabled: boolean;
  compatible: boolean; trust: 'declarative' | 'sandbox' | 'reviewed-native' | 'reviewed-sandbox' | 'unadmitted' | 'stub';
};
export type WidgetEntry = CatalogEntry<WidgetDefinition>;
export type TemplateEntry = CatalogEntry<TemplateDefinition>;
export type PluginPageEntry = CatalogEntry<PluginPageDefinition> & { digest?: string; granted: boolean };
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
