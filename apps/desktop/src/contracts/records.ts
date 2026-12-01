import { z } from 'zod';

const key = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);
const title = z.string().trim().min(1).max(120);
const text = z.string().max(500);
export const recordValue = z.union([text, z.number(), z.boolean(), z.null()]);
export const recordValues = z.record(key, recordValue);
const fieldType = z.enum(['text', 'number', 'boolean', 'date', 'status']);
const field = z.strictObject({
  id: key, title, type: fieldType, required: z.boolean().optional(), default: recordValue.optional(),
  options: z.array(title).min(1).max(30).optional(),
});
type Field = z.infer<typeof field>;

export function validRecordValue(field: Field, value: unknown): boolean {
  if (value === null) return !field.required;
  switch (field.type) {
    case 'text': return text.safeParse(value).success && (!field.required || String(value).trim().length > 0);
    case 'number': return z.number().safeParse(value).success;
    case 'boolean': return typeof value === 'boolean';
    case 'date': return z.iso.date().safeParse(value).success;
    case 'status': return Boolean(field.options?.some((option) => option === value));
  }
}

function validField(field: Field) {
  const options = field.options ?? [];
  if (field.type === 'status' ? !options.length || new Set(options).size !== options.length : field.options !== undefined) return false;
  return field.default === undefined || validRecordValue(field, field.default);
}

export const collectionSchema = z.strictObject({
  id: key, title, fields: z.array(field).min(1).max(64), statusField: key.optional(),
}).refine(({ fields, statusField }) => {
  const statuses = fields.filter(({ type }) => type === 'status');
  return new Set(fields.map(({ id }) => id)).size === fields.length && fields.every(validField) &&
    (statusField ? statuses.length === 1 && statuses[0]?.id === statusField : statuses.length === 0);
}, 'Use unique field IDs, valid defaults, and a single declared status field with unique options.');

export const collectionReference = z.union([z.uuid(), z.templateLiteral(['@', key])]);
export const collectionQuery = z.strictObject({
  collection: collectionReference, filter: recordValues.optional(),
  sort: z.strictObject({ field: key, direction: z.enum(['asc', 'desc']) }).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).max(100_000).optional(),
  format: z.enum(['collection', 'table']).optional(),
  fields: z.array(key).min(1).max(20).optional(),
});
const rowTarget = { row: z.uuid(), rowRevision: z.number().int().positive() };
export const recordMutation = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('create'), values: recordValues }),
  z.strictObject({ operation: z.literal('patch'), ...rowTarget, values: recordValues }),
  z.strictObject({ operation: z.literal('delete'), ...rowTarget }),
  z.strictObject({ operation: z.literal('undo'), ...rowTarget }),
]);
const recordRow = z.strictObject({ id: z.uuid(), revision: z.number().int().positive(), values: recordValues.nullable(), canUndo: z.boolean() });
export const collectionSnapshot = z.strictObject({
  schema: collectionSchema, rows: z.array(recordRow).max(100), deleted: z.array(recordRow).max(20), more: z.boolean(),
});

export type CollectionSchema = z.infer<typeof collectionSchema>;
export type CollectionQuery = z.infer<typeof collectionQuery>;
export type CollectionSnapshot = z.infer<typeof collectionSnapshot>;
export type RecordRow = z.infer<typeof recordRow>;
export type RecordMutation = z.infer<typeof recordMutation>;
export type RecordValues = z.infer<typeof recordValues>;
