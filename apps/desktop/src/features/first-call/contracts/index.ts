export { officeTarget, parseOfficeTarget, pageTarget, parsePageTarget, findPlugin, pluginTarget, resolvePluginId } from '@difm/contracts';

export { contextEntity, libraryFilters, pageContextSnapshot, type ContextEntity, type LibraryFilters, type PageContextSnapshot } from '@difm/contracts';

export function omitRedundantLiteralTypes({ jsonSchema }: { jsonSchema: Record<string, unknown> }) {
  if (jsonSchema.const !== undefined || jsonSchema.enum !== undefined) {
    delete jsonSchema.type;
  }
}

export { chatTableRowLimit } from '@difm/contracts';
