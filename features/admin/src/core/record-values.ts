import { validRecordValue, type CollectionQuery, type CollectionSchema, type RecordMutation, type RecordRow, type RecordValues } from '@difm/contracts';
export type Snapshot = RecordValues | null;

export function readValues(schema: CollectionSchema, input: RecordValues, previous?: RecordValues) {
  for (const key of Object.keys(input)) {
    if (!schema.fields.some(({ id }) => id === key)) throw new Error(`Unknown collection field ${key}.`);
  }
  return Object.fromEntries(schema.fields.map((field) => {
    const { id } = field;
    const value = Object.hasOwn(input, id) ? input[id] : (previous ? previous[id] : field.default) ?? null;
    if (!validRecordValue(field, value)) throw new Error(`Enter a valid value for ${field.title}.`);
    return [id, value];
  })) as RecordValues;
}

export function readFields(schema: CollectionSchema, { filter, sort, fields }: CollectionQuery) {
  const available = new Map(schema.fields.map((field) => [field.id, field]));
  for (const id of [...Object.keys(filter ?? {}), ...(fields ?? []), ...(sort ? [sort.field] : [])]) {
    if (!available.has(id)) throw new Error(`Unknown collection field ${id}.`);
  }
  for (const [id, value] of Object.entries(filter ?? {})) {
    if (!validRecordValue(available.get(id)!, value)) throw new Error(`Invalid filter value for ${id}.`);
  }
}

export function nextRow(schema: CollectionSchema, current: RecordRow, history: Snapshot[], input: Exclude<RecordMutation, { operation: 'create' }>) {
  if (input.operation === 'undo') {
    if (!history.length) throw new Error('This row has no change to undo.');
    return history.pop()!;
  }
  if (current.values === null) throw new Error('Restore this row before editing it.');
  const next = input.operation === 'delete' ? null : readValues(schema, input.values, current.values);
  if (JSON.stringify(next) !== JSON.stringify(current.values)) history.push(current.values);
  return next;
}
