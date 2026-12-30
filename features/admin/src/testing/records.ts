import { deepStrictEqual, equal, throws } from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { collectionSchema, type RecordValues } from '@difm/contracts';
import type { RecordsPort } from '../core/ports.ts';
import { nextRow, readFields, readValues, type Snapshot } from '../core/record-values.ts';
import { createRecords } from '../adapters/records/store.ts';

type Row = { id: string; collection: string; revision: number; values: Snapshot; history: Snapshot[] };
const rowView = ({ id, revision, values, history }: Row) =>
  ({ id, revision, values: structuredClone(values), canUndo: history.length > 0 });

function compare(a: RecordValues[string], b: RecordValues[string]) {
  if (a === b) return 0;
  if (a == null || b == null) return a == null ? -1 : 1;
  if (typeof a === 'string' && typeof b === 'string') return Buffer.compare(Buffer.from(a), Buffer.from(b));
  return Number(a) - Number(b);
}

function memoryQuery(rows: () => Map<string, Row>, get: RecordsPort['get']): RecordsPort['query'] {
  return (input) => {
    const schema = get(input.collection);
    readFields(schema, input);
    const all = [...rows().values()].reverse().filter((row) => row.collection === input.collection);
    const matches = all.filter(({ values }) => values !== null &&
      Object.entries(input.filter ?? {}).every(([field, expected]) => values[field] === expected));
    const { sort, limit = 100, offset = 0 } = input;
    if (sort) matches.sort((a, b) => (sort.direction === 'asc' ? 1 : -1) *
      compare(a.values?.[sort.field] ?? null, b.values?.[sort.field] ?? null));
    const page = matches.slice(offset, offset + limit).map(rowView);
    if (input.format === 'table') {
      const fields = input.fields ?? schema.fields.slice(0, 20).map(({ id }) => id);
      return page.map(({ values }) => fields.map((field) => values?.[field] ?? null));
    }
    return { schema, rows: page, deleted: all.filter(({ values, history }) => values === null && history.length > 0).slice(0, 20).map(rowView),
      more: matches.length > offset + limit };
  };
}

/** In-memory collection store with the same validation, row history and rollback fences. */
export function createMemoryRecords(changed: () => void = () => {}): RecordsPort {
  let collections = new Map<string, ReturnType<typeof collectionSchema.parse>>();
  let rows = new Map<string, Row>();
  let inTransaction = false;
  const get = (id: string) => {
    const schema = collections.get(id);
    if (!schema) throw new Error('This collection is unavailable. Review the binding in the page editor.');
    return structuredClone(schema);
  };
  return {
    get, query: memoryQuery(() => rows, get),
    row: (collection, id) => {
      const row = rows.get(id);
      if (!row || row.collection !== collection) return undefined;
      return { values: structuredClone(row.values), revision: row.revision,
        undoRemoves: row.history.at(-1) === null && row.values !== null };
    },
    list: () => [...collections.keys()].reverse().slice(0, 100).map((id) => ({ id, schema: get(id) })),
    create: (input) => {
      const id = randomUUID();
      collections.set(id, collectionSchema.parse(input));
      return id;
    },
    transaction: (apply) => {
      if (inTransaction) throw new Error('A collection transaction is already open.');
      const saved = structuredClone({ collections, rows });
      inTransaction = true;
      try { return apply(); }
      catch (error) { ({ collections, rows } = saved); throw error; }
      finally { inTransaction = false; }
    },
    write: (collection, input) => {
      const schema = get(collection);
      if (input.operation === 'create') {
        const id = randomUUID();
        rows.set(id, { id, collection, revision: 1, values: readValues(schema, input.values), history: [null] });
      } else {
        const row = rows.get(input.row);
        if (!row || row.collection !== collection || row.revision !== input.rowRevision) throw new Error('This row changed.');
        const history = structuredClone(row.history);
        const values = nextRow(schema, rowView(row), history, input);
        if (JSON.stringify(values) === JSON.stringify(row.values) && input.operation !== 'undo') return;
        rows.set(row.id, { ...row, revision: row.revision + 1, values, history: history.slice(-20) });
      }
      changed();
    },
  };
}

export function createSqliteRecordsFixture(changed: () => void = () => {}) {
  const db = new DatabaseSync(':memory:');
  return { records: createRecords(db, changed), close: () => db.close() };
}

export function runRecordsPortContractTests(factory: () => { records: RecordsPort; close?: () => void }) {
  const { records, close } = factory();
  try {
    const collection = records.create({ id: 'demo', title: 'Demo', fields: [{ id: 'title', type: 'text', title: 'Title', required: true }] });
    const read = () => {
      const result = records.query({ collection });
      if (Array.isArray(result)) throw new Error('Expected collection snapshot.');
      return result;
    };
    records.write(collection, { operation: 'create', values: { title: 'First' } });
    const [first] = read().rows;
    if (!first) throw new Error('Expected a stored record.');
    records.write(collection, { operation: 'delete', row: first.id, rowRevision: first.revision });
    equal(read().rows.length, 0);
    equal(read().deleted[0]?.revision, 2);
    throws(() => records.write(collection, { operation: 'undo', row: first.id, rowRevision: 1 }));
    records.write(collection, { operation: 'undo', row: first.id, rowRevision: 2 });
    deepStrictEqual(records.query({ collection, format: 'table', fields: ['title'] }), [['First']]);
    throws(() => records.transaction(() => {
      records.write(collection, { operation: 'create', values: { title: 'Rolled back' } });
      throw new Error('Rollback fixture');
    }));
    equal(read().rows.length, 1);
  } finally { close?.(); }
}
