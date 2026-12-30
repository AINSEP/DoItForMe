import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { transaction } from './transaction.mjs';

function open(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE items (name TEXT NOT NULL)');
  const insert = db.prepare('INSERT INTO items VALUES (?)');
  const select = db.prepare('SELECT name FROM items ORDER BY rowid');
  return { db, add: (name) => insert.run(name), names: () => select.all().map(({ name }) => name) };
}

test('commits synchronous work and returns its value', (t) => {
  const { db, add, names } = open(t);
  const result = transaction(db, () => {
    add('one');
    return 42;
  }, 'deferred');
  assert.equal(result, 42);
  assert.equal(db.isTransaction, false);
  assert.deepEqual(names(), ['one']);
});

test('rolls back work and rethrows the original error', (t) => {
  const { db, add, names } = open(t);
  const error = new Error('work failed');
  assert.throws(() => transaction(db, () => {
    add('one');
    throw error;
  }), (thrown) => thrown === error);
  assert.equal(db.isTransaction, false);
  assert.deepEqual(names(), []);
});

test('nested work uses savepoints and leaves the outer transaction in control', (t) => {
  const { db, add, names } = open(t);
  transaction(db, () => {
    add('outer');
    transaction(db, () => add('inner'));
    assert.throws(() => transaction(db, () => {
      add('discarded');
      throw new Error('nested failure');
    }), /nested failure/u);
    assert.equal(db.isTransaction, true);
    add('outer continued');
  });
  assert.deepEqual(names(), ['outer', 'inner', 'outer continued']);
});

test('reports the work and rollback errors together', (t) => {
  const { db, add } = open(t);
  const cleanup = new Error('rollback failed');
  const work = new Error('work failed');
  let workFailed = false;
  const refused = [];
  const connection = {
    get isTransaction() { return db.isTransaction; },
    exec(sql) {
      if (!workFailed) return db.exec(sql);
      refused.push(sql);
      throw cleanup;
    },
  };
  assert.throws(() => transaction(connection, () => {
    add('uncommitted');
    workFailed = true;
    throw work;
  }), (error) => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, [work, cleanup]);
    return true;
  });
  assert.equal(refused.length, 1);
  assert.match(refused[0], /^rollback$/iu);
});
