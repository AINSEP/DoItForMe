import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrateRouteSlugStorage } from './route-slug-migration.ts';
import { openRouteSlugStore } from './route-slug-store.ts';

const sources = [{ family: 'message', table: 'messages', title: 'row.title' }];

async function database(records: number) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE messages (id TEXT PRIMARY KEY, title TEXT) STRICT');
  await migrateRouteSlugStorage({ db, file: ':memory:' });
  const insert = db.prepare('INSERT INTO messages VALUES (?, NULL)');
  for (let n = 1; n <= records; n++) insert.run('m' + n);
  return db;
}

/** Records the SQL of every statement run through the database, one entry per execution. */
function watch(db: DatabaseSync) {
  const executed: string[] = [];
  const prepare = db.prepare.bind(db);
  db.prepare = (sql) => {
    const statement = prepare(sql);
    for (const name of ['get', 'all', 'run'] as const) {
      const run = statement[name].bind(statement) as (...values: unknown[]) => unknown;
      Object.assign(statement, { [name]: (...values: unknown[]) => { executed.push(sql); return run(...values); } });
    }
    return statement;
  };
  return executed;
}

test('titleless records are numbered without probing every earlier number again', async () => {
  const db = await database(300);
  try {
    let executed = watch(db);
    openRouteSlugStore(db, sources);
    ok(executed.length < 300 * 8, `${executed.length} statements for 300 records`);

    executed = watch(db);
    const store = openRouteSlugStore(db, sources);
    db.exec("INSERT INTO messages VALUES ('later', NULL)");
    deepStrictEqual(store.lookup('message', 'later'), { id: 'later', slug: 'untitled-message-301' });
    ok(executed.length < 20, `${executed.length} statements for one new record`);
  } finally { db.close(); }
});

test('a record that returns gets its own earlier address back', async () => {
  const db = await database(3);
  try {
    const store = openRouteSlugStore(db, sources);
    db.exec("DELETE FROM messages WHERE id = 'm2'");
    equal(store.lookup('message', 'untitled-message-2'), undefined);
    db.exec("INSERT INTO messages VALUES ('new', NULL)");
    deepStrictEqual(store.lookup('message', 'new'), { id: 'new', slug: 'untitled-message-4' });
    db.exec("INSERT INTO messages VALUES ('m2', NULL)");
    deepStrictEqual(store.lookup('message', 'm2'), { id: 'm2', slug: 'untitled-message-2' });
  } finally { db.close(); }
});

test('an address is found by an index, not by reading every record of its family', async () => {
  const db = await database(3);
  try {
    const executed = watch(db);
    openRouteSlugStore(db, sources).lookup('message', 'untitled-message-2');
    const query = executed.find((sql) => /^SELECT id,\s?slug[\s\S]*ORDER BY/u.test(sql));
    ok(query);
    const plan = db.prepare('EXPLAIN QUERY PLAN ' + query).all('message', 'x', 'message', 'x', 'message', 'x');
    const searches = plan.map(({ detail }) => String(detail)).filter((detail) => /^(?:SEARCH|SCAN) (?:route_|a\b|r\b)/u.test(detail));
    ok(searches.length >= 4);
    for (const detail of searches) ok(/^SEARCH .*\(family=\? AND (?:id|slug)=\?\)/u.test(detail), detail);
  } finally { db.close(); }
});
