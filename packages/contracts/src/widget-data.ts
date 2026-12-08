import type { z } from 'zod';
import type { dataSchema } from './plugin-page.ts';

type Schema = z.output<typeof dataSchema>;

function matchesObject(schema: Schema, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const properties = schema.properties ?? {};
  return (schema.required ?? []).every((key) => Object.hasOwn(value, key)) &&
    Object.entries(value).every(([key, item]) => Object.hasOwn(properties, key) && matchesData(properties[key]!, item));
}

const matchesString = (schema: Schema, value: unknown) => typeof value === 'string' && value.length <= (schema.maxLength ?? 12_000);
const matchesNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);

function matchesArray(schema: Schema, value: unknown) {
  const itemSchema = schema.items;
  return itemSchema && Array.isArray(value) && value.length <= (schema.maxItems ?? 250) &&
    value.every((item) => matchesData(itemSchema, item));
}

export function matchesData(schema: Schema, value: unknown): boolean {
  switch (schema.type) {
    case 'array': return Boolean(matchesArray(schema, value));
    case 'object': return matchesObject(schema, value);
    case 'number': return matchesNumber(value);
    case 'string': return matchesString(schema, value);
    case 'boolean': return typeof value === 'boolean';
    case 'null': return value === null;
  }
}
