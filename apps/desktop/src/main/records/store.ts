import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { collectionSchema, validRecordValue, type CollectionQuery, type CollectionSchema,
  type RecordMutation, type RecordRow, type RecordValues } from '../../contracts/records.ts';

type Row = { id: string; revision: number; data: string | null; history: string };
type Snapshot = RecordValues | null;

function readValues(schema: CollectionSchema, input: RecordValues, previous?: RecordValues) {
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

function decode({ id, revision, data, history }: Row): RecordRow {
  return { id, revision, values: data === null ? null : JSON.parse(data) as RecordValues,
    canUndo: (JSON.parse(history) as Snapshot[]).length > 0 };
}

function readFields(schema: CollectionSchema, { filter, sort, fields }: CollectionQuery) {
  const available = new Map(schema.fields.map((field) => [field.id, field]));
  for (const id of [...Object.keys(filter ?? {}), ...(fields ?? []), ...(sort ? [sort.field] : [])]) {
    if (!available.has(id)) throw new Error(`Unknown collection field ${id}.`);
  }
  for (const [id, value] of Object.entries(filter ?? {})) {
    if (!validRecordValue(available.get(id)!, value)) throw new Error(`Invalid filter value for ${id}.`);
  }
}

function orderedRows(db: DatabaseSync, query: CollectionQuery) {
  const { collection, filter, sort, limit = 100, offset = 0 } = query;
  const predicates = Object.entries(filter ?? {});
  const where = predicates.map(() => 'AND json_extract(data, ?) IS ?').join(' ');
  const path = (id: string) => `$."${id}"`;
  const args = predicates.flatMap(([id, value]) => [path(id), typeof value === 'boolean' ? Number(value) : value]);
  const order = sort ? `json_extract(data, ?) ${sort.direction === 'asc' ? 'ASC' : 'DESC'}, ` : '';
  return db.prepare(`SELECT * FROM record_rows WHERE collection_id = ? AND data IS NOT NULL ${where}
    ORDER BY ${order} rowid DESC LIMIT ? OFFSET ?`).all(collection, ...args, ...(sort ? [path(sort.field)] : []), limit + 1, offset) as Row[];
}

function bindQueries(db: DatabaseSync, get: (id: string) => CollectionSchema) {
  const deleted = db.prepare('SELECT * FROM record_rows WHERE collection_id = ? AND data IS NULL AND history != \'[]\' ORDER BY rowid DESC LIMIT 20');
  return (query: CollectionQuery) => {
    const schema = get(query.collection);
    readFields(schema, query);
    const limit = query.limit ?? 100;
    const found = orderedRows(db, query);
    const rows = found.slice(0, limit).map(decode);
    if (query.format === 'table') {
      const fields = query.fields ?? schema.fields.slice(0, 20).map(({ id }) => id);
      return rows.map(({ values }) => fields.map((field) => values?.[field] ?? null));
    }
    return { schema, rows, deleted: (deleted.all(query.collection) as Row[]).map(decode), more: found.length > limit };
  };
}

function nextRow(schema: CollectionSchema, current: RecordRow, history: Snapshot[], input: Exclude<RecordMutation, { operation: 'create' }>) {
  if (input.operation === 'undo') {
    if (!history.length) throw new Error('This row has no change to undo.');
    return history.pop()!;
  }
  if (current.values === null) throw new Error('Restore this row before editing it.');
  const next = input.operation === 'delete' ? null : readValues(schema, input.values, current.values);
  if (JSON.stringify(next) !== JSON.stringify(current.values)) history.push(current.values);
  return next;
}

function bindWrites(db: DatabaseSync, get: (id: string) => CollectionSchema, changed: () => void) {
  const insert = db.prepare("INSERT INTO record_rows (id, collection_id, revision, data, history) VALUES (?, ?, 1, ?, '[null]')");
  const read = db.prepare('SELECT * FROM record_rows WHERE id = ? AND collection_id = ?');
  const write = db.prepare('UPDATE record_rows SET data = ?, history = ?, revision = revision + 1 WHERE id = ? AND collection_id = ? AND revision = ?');
  return (collection: string, input: RecordMutation) => {
    const schema = get(collection);
    if (input.operation === 'create') {
      insert.run(randomUUID(), collection, JSON.stringify(readValues(schema, input.values)));
      changed();
      return;
    }
    const row = read.get(input.row, collection) as Row | undefined;
    if (!row || row.revision !== input.rowRevision) throw new Error('This row changed. Refresh and apply your edit again.');
    const current = decode(row);
    const history = JSON.parse(row.history) as Snapshot[];
    const next = nextRow(schema, current, history, input);
    const data = next === null ? null : JSON.stringify(next);
    if (row.data === data && input.operation !== 'undo') return;
    if (!write.run(data, JSON.stringify(history.slice(-20)), row.id, collection, row.revision).changes) {
      throw new Error('This row changed. Refresh and apply your edit again.');
    }
    changed();
  };
}

export function createRecords(db: DatabaseSync, changed: () => void) {
  db.exec(`CREATE TABLE IF NOT EXISTS record_collections (id TEXT PRIMARY KEY, schema TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS record_rows (
      id TEXT PRIMARY KEY, collection_id TEXT NOT NULL REFERENCES record_collections(id),
      revision INTEGER NOT NULL, data TEXT, history TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS record_rows_collection ON record_rows(collection_id)`);
  const read = db.prepare('SELECT schema FROM record_collections WHERE id = ?');
  const insert = db.prepare('INSERT INTO record_collections (id, schema) VALUES (?, ?)');
  const get = (id: string) => {
    const row = read.get(id);
    if (!row) throw new Error('This collection is unavailable. Review the binding in the page editor.');
    return collectionSchema.parse(JSON.parse(String(row['schema'])));
  };
  return {
    get,
    list: () => db.prepare('SELECT id, schema FROM record_collections ORDER BY rowid DESC LIMIT 100')
      .all().map((row) => ({ id: String(row['id']), schema: collectionSchema.parse(JSON.parse(String(row['schema']))) })),
    create: (proposal: CollectionSchema) => {
      const id = randomUUID();
      insert.run(id, JSON.stringify(collectionSchema.parse(proposal)));
      return id;
    },
    transaction: <T>(apply: () => T): T => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = apply();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    query: bindQueries(db, get),
    write: bindWrites(db, get, changed),
  };
}

export type RecordsService = ReturnType<typeof createRecords>;
