import { transaction } from '@difm/storage/transaction';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { collectionSchema, type CollectionQuery, type CollectionSchema,
  type RecordMutation, type RecordRow, type RecordValues } from '@difm/contracts';

type Row = { id: string; revision: number; data: string | null; history: string };
import { readValues, readFields, nextRow, type Snapshot } from '../../core/record-values.ts';
import type { RecordsPort } from '../../core/ports.ts';

function decode({ id, revision, data, history }: Row): RecordRow {
  return { id, revision, values: data === null ? null : JSON.parse(data) as RecordValues,
    canUndo: (JSON.parse(history) as Snapshot[]).length > 0 };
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

function bindRow(db: DatabaseSync): RecordsPort['row'] {
  return (collection, id) => {
    const row = db.prepare('SELECT * FROM record_rows WHERE id = ? AND collection_id = ?').get(id, collection) as Row | undefined;
    if (!row) return undefined;
    const history = JSON.parse(row.history) as Snapshot[];
    return { values: decode(row).values, revision: row.revision, undoRemoves: history.at(-1) === null && row.data !== null };
  };
}

export function createRecords(db: DatabaseSync, changed: () => void): RecordsPort {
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
    transaction: (apply) => transaction(db, apply),
    query: bindQueries(db, get),
    write: bindWrites(db, get, changed),
    row: bindRow(db),
  };
}

export type RecordsService = ReturnType<typeof createRecords>;
