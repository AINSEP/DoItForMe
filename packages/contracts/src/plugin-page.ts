import { z } from 'zod';

export const key = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);
export const uiVersion = z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/u);
export const contributionId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}\/[a-z][a-z0-9-]{0,63}$/u)
  .meta({ examples: ['example/template'] });
const text = z.string().trim().min(1).max(120);
export const file = z.string().max(200).regex(/^(?:[\w-]+\/)*[\w-]+\.[\w.]+$/u);
export const command = z.strictObject({ id: z.string().max(100), version: uiVersion, scope: z.enum(['read', 'local-write', 'external']) });
const requirement = z.strictObject({ kind: z.enum(['widget', 'connection', 'command']), id: z.string().max(150), version: uiVersion.optional() });
export const contribution = z.strictObject({
  id: key, version: uiVersion, title: text, description: z.string().max(500),
  tags: z.array(text).max(16), requires: z.array(requirement).max(20).default([]),
  previewAsset: file.optional(), minHostApi: z.number().int().positive().default(1),
});

// The portable data schema supports bounded JSON values and has no external references.
export type DataSchema = {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null';
  properties?: Record<string, DataSchema>; required?: string[]; items?: DataSchema; maxItems?: number; maxLength?: number;
};
export const field = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/u);
export const dataSchema: z.ZodType<DataSchema> = z.strictObject({
  type: z.enum(['string', 'number', 'boolean', 'array', 'object', 'null']),
  get properties() { return z.record(field, dataSchema).optional(); },
  required: z.array(field).max(64).optional(),
  get items() { return dataSchema.optional(); },
  maxItems: z.number().int().min(0).max(250).optional(),
  maxLength: z.number().int().min(0).max(12_000).optional(),
});

export const pluginPageDefinition = contribution.extend({
  rendererKey: key, artifact: file.optional(), artifactDigest: z.hash('sha256').optional(), routeKey: key,
  nav: z.strictObject({ label: text, order: z.number().int().min(0).max(1000) }),
  requiresPermissions: z.array(key).max(20), commands: z.array(command).max(24), configuration: dataSchema.optional(),
  hostContract: z.literal(1), stub: z.literal(true).optional(),
}).refine(({ stub, artifactDigest }) => stub || artifactDigest, 'Declare the reviewed artifact digest.');

export const pluginPageRoute = z.string().regex(/^plugin\/[a-z0-9][a-z0-9-]{0,79}\/[a-z][a-z0-9-]{0,63}$/u);

export type PluginPageDefinition = z.output<typeof pluginPageDefinition>;
// The host supplies this client to an admitted page through its isolated command channel.
export interface PluginPageClient<Commands extends Record<string, { input: unknown; output: unknown }>> {
  invoke<Key extends keyof Commands & string>(id: Key, input: Commands[Key]['input']): Promise<Commands[Key]['output']>;
}

export type CatalogEntry<T> = T & {
  qualifiedId: string; pluginId: string; publisher: string; packageVersion: string; enabled: boolean;
  compatible: boolean; trust: 'declarative' | 'sandbox' | 'reviewed-native' | 'reviewed-sandbox' | 'unadmitted' | 'stub';
};
export type PluginPageEntry = CatalogEntry<PluginPageDefinition> & { digest?: string; granted: boolean };
