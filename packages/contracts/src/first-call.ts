export function omitRedundantLiteralTypes({ jsonSchema }: { jsonSchema: Record<string, unknown> }) {
  if (jsonSchema.const !== undefined || jsonSchema.enum !== undefined) {
    delete jsonSchema.type;
  }
}
