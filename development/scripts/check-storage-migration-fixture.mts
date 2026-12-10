// Run with node --conditions=@difm/source --import tsx development/scripts/check-storage-migration-fixture.mts.
// Every database is created here; there is no option to supply a user profile.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { transaction } from '../../packages/storage/transaction.mjs';
import { createAppValues } from '../../apps/desktop/src/main/app-values.ts';
import { migrateAppStorage } from '../../apps/desktop/src/main/app-storage-migrations.ts';
import { sqliteClient, sqliteTransaction } from '../../apps/desktop/src/main/sqlite-client.ts';
import { createSavedCharts } from '../../features/admin/src/adapters/saved-charts.ts';
import { createToolActivity } from '../../features/admin/src/adapters/tool-activity.ts';

const directory = mkdtempSync(path.join(tmpdir(), 'difm-r3a-fixture-'));
const histories = ['0001_app_values', '0002_saved_charts', '0003_tool_activity', '0004_mcp_oauth_vault', '0005_playground_canvas'];
const ledger = 'difm_app_storage_migrations';
const spec = { chart: { title: 'Fixture chart', style: 'bar' as const, series: 'Count', rows: [{ name: 'Synthetic', value: 3 }] } };
const columns = (db: DatabaseSync, table: string) => db.prepare(`PRAGMA table_info(${table})`).all().map(({ name }) => name);

function makeFixture(file: string, shape: 'legacy' | 'partial' | 'current') {
  using db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE navigation (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE saved_visualizations (id TEXT PRIMARY KEY, spec TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())) STRICT;
    CREATE TABLE tool_attempts (
      seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, at TEXT NOT NULL,
      run_id TEXT NOT NULL, principal TEXT NOT NULL, agent TEXT NOT NULL, tool TEXT NOT NULL,
      source TEXT NOT NULL, risk TEXT NOT NULL, approval TEXT NOT NULL, outcome TEXT NOT NULL,
      digest TEXT NOT NULL, duration_ms INTEGER
    ) STRICT;
    CREATE INDEX tool_attempts_run ON tool_attempts(run_id, source);
    INSERT INTO app_settings VALUES ('workspace-setup-complete', 'true');
    INSERT INTO navigation VALUES ('chatHistoryOpen', 'false');
    INSERT INTO tool_attempts VALUES
       (17, 'fixture-attempt', '2026-12-06T00:00:00.000Z', 'fixture-run', 'desktop-operator',
        'fixture-agent', 'tasks.list', 'command', 'read', 'not-required', 'completed', 'fixture-digest', 12);
  `);
  db.prepare('INSERT INTO saved_visualizations(rowid,id,spec,created_at) VALUES (?,?,?,?)')
    .run(11, 'fixture-chart', JSON.stringify(spec), 42);
  if (shape !== 'legacy') db.exec(`
    ALTER TABLE saved_visualizations ADD COLUMN view_id TEXT;
    ALTER TABLE tool_attempts ADD COLUMN login_username TEXT;
    UPDATE saved_visualizations SET view_id = 'fixture-view';
    UPDATE tool_attempts SET login_username = 'fixture-user';
  `);
  if (shape === 'current') db.exec(`
    ALTER TABLE saved_visualizations ADD COLUMN trashed_at INTEGER;
    ALTER TABLE tool_attempts ADD COLUMN login_site TEXT;
    UPDATE tool_attempts SET login_site = 'example.invalid';
  `);
}

function snapshot(db: DatabaseSync, schema: string[][]) {
  const tables = ['app_settings', 'navigation', 'saved_visualizations', 'tool_attempts'];
  return tables.map((table, i) => db.prepare(`SELECT rowid AS fixture_rowid, ${schema[i]!.join(', ')} FROM ${table} ORDER BY rowid`).all());
}

async function checkCopy(shape: Parameters<typeof makeFixture>[1]) {
  const original = path.join(directory, `${shape}.sqlite`);
  const file = path.join(directory, `${shape}-copy.sqlite`);
  makeFixture(original, shape);
  const originalBytes = readFileSync(original);
  copyFileSync(original, file);
  let current: ReturnType<typeof snapshot>;
  {
    using db = new DatabaseSync(file);
    const beforeColumns = ['app_settings', 'navigation', 'saved_visualizations', 'tool_attempts'].map((table) => columns(db, table) as string[]);
    const before = snapshot(db, beforeColumns);
    assert.deepEqual((await migrateAppStorage({ db, file })).applied, histories);
    assert.deepEqual(snapshot(db, beforeColumns), before, 'all old values and rowids are unchanged');
    assert.equal(db.prepare('PRAGMA integrity_check').get()?.['integrity_check'], 'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    assert.ok(columns(db, 'saved_visualizations').includes('trashed_at'));
    assert.ok(columns(db, 'saved_visualizations').includes('view_id'));
    assert.ok(columns(db, 'tool_attempts').includes('login_site'));
    assert.ok(columns(db, 'tool_attempts').includes('login_username'));
    for (const column of ['name', 'description', 'notes']) assert.ok(columns(db, 'saved_visualizations').includes(column));
    assert.deepEqual(columns(db, 'playground_canvas'), ['id', 'spec', 'saved_id', 'x', 'y', 'w', 'h', 'created_at', 'removed_at']);
    current = snapshot(db, beforeColumns);
    const values = createAppValues({ db });
    assert.equal(values.read({ key: 'workspace-setup-complete' }), true);
    assert.equal(values.read({ key: 'chatHistoryOpen' }), false);
    const charts = createSavedCharts({ db, newId: () => 'new-fixture-chart', changed: () => {},
      views: { pinExisting: () => {}, createPinned: () => ({ id: 'new-fixture-view' }) } });
    assert.deepEqual(charts.list(), [{ id: 'fixture-chart', spec, ...(shape !== 'legacy' ? { viewId: 'fixture-view' } : {}) }]);
    assert.equal((await createToolActivity(db).list({})).rows[0]?.cursor, 17);
    assert.deepEqual(snapshot(db, beforeColumns), current);
  }
  using reopened = new DatabaseSync(file);
  assert.deepEqual((await migrateAppStorage({ db: reopened, file })).alreadyApplied, histories);
  assert.deepEqual((await migrateAppStorage({ db: reopened, file })).applied, []);
  assert.equal(reopened.prepare(`SELECT COUNT(*) AS count FROM ${ledger}`).get()?.['count'], histories.length);
  assert.deepEqual(readFileSync(original), originalBytes, 'the source fixture was not touched');
}

async function checkFreshAndFailure() {
  const file = path.join(directory, 'fresh.sqlite');
  using fresh = new DatabaseSync(file);
  assert.deepEqual((await migrateAppStorage({ db: fresh, file })).applied, histories);
  fresh.prepare(`UPDATE ${ledger} SET checksum = ? WHERE id = ?`).run('0'.repeat(64), histories[0]!);
  await assert.rejects(migrateAppStorage({ db: fresh, file }), { name: 'MigrationChecksumError' });

  const failedFile = path.join(directory, 'failure.sqlite');
  using failed = new DatabaseSync(failedFile);
  failed.exec('CREATE VIEW tool_attempts AS SELECT 1 AS seq');
  await assert.rejects(migrateAppStorage({ db: failed, file }));
  assert.equal(failed.isTransaction, false);
  assert.deepEqual(failed.prepare('SELECT name FROM sqlite_schema ORDER BY name').all().map(({ name }) => name), ['tool_attempts']);
}

function checkTransactions() {
  using db = new DatabaseSync(':memory:');
  const client = sqliteClient({ db, file: ':memory:' });
  db.exec('CREATE TABLE entries (id INTEGER PRIMARY KEY);');
  const put = db.prepare('INSERT INTO entries VALUES (?)');
  const ids = () => db.prepare('SELECT id FROM entries ORDER BY id').all().map(({ id }) => id);
  const err = new Error('fixture rollback');
  // These are the same transaction modes used by the desktop and feature adapters.
  assert.equal(transaction(db, () => { put.run(1); return 7; }), 7);
  assert.throws(() => transaction(db, () => { put.run(2); throw err; }, 'deferred'), (error) => error === err);
  sqliteTransaction({ db, work: () => {
    put.run(3);
    assert.throws(() => transaction(client, () => {
      put.run(4);
      transaction(client, () => put.run(5), 'savepoint');
      throw err;
    }, 'savepoint'), (error) => error === err);
    assert.equal(db.isTransaction, true);
    transaction(client, () => put.run(6), 'savepoint');
  } });
  assert.deepEqual(ids(), [1, 3, 6]);
  assert.throws(() => transaction(db, () => db.exec('INSERT OR ROLLBACK INTO entries VALUES (1)')), /UNIQUE/);
  assert.equal(db.isTransaction, false);
}

try {
  for (const shape of ['legacy', 'partial', 'current'] as const) {
    await checkCopy(shape);
    console.log(`Passed ${shape} fixture copy and second open`);
  }
  await checkFreshAndFailure();
  checkTransactions();
  console.log('Passed fresh database, checksum refusal, failed migration rollback, and nested transactions');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
