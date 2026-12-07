import { z } from 'zod';

const uuid = z.uuid();
export { officeTarget, parseOfficeTarget } from '@difm/contracts';
export const pageTarget = z.strictObject({
  id: uuid.optional(), revision: z.number().int().positive().optional(),
  route: z.string().regex(/^#?\/?(?:view-[\da-f-]+|views\?view=[\da-f-]+)$/iu).optional(),
});

export { findPlugin, pluginTarget, resolvePluginId } from '@difm/contracts';

export function parsePageTarget({ id, revision, route }: z.output<typeof pageTarget>) {
  const routeId = route ? uuid.parse(route.replace(/^#?\/?(?:view-|views\?view=)/iu, '')) : undefined;
  if (id && routeId && id !== routeId) throw new Error('id and route must name the same page.');
  return { id: id ?? routeId, revision };
}

export { contextEntity, libraryFilters, pageContextSnapshot, type ContextEntity, type LibraryFilters, type PageContextSnapshot } from '@difm/contracts';

export function omitRedundantLiteralTypes({ jsonSchema }: { jsonSchema: Record<string, unknown> }) {
  if (jsonSchema.const !== undefined || jsonSchema.enum !== undefined) {
    delete jsonSchema.type;
  }
}

export { chatTableRowLimit } from '@difm/contracts';
