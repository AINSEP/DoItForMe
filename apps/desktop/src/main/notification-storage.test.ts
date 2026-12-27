import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { DesktopNotification } from '@difm/contracts';
import { migrateNotifications } from '@difm/messaging-notify/adapters';
import { withSyncSqliteTransaction, sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import type { FencedOutboxPort } from '@jini-ai/infra/events/outbox';
import { createSqliteNotificationStore, type NotificationStore } from '@jini-ai/infra/notifications';
import { sqliteClient } from './sqlite-client.ts';

// The last main commit whose notification storage was the app's own package.
const previous = 'e9958d3';
const root = resolve(import.meta.dirname, '../../../..');
const history = (() => {
  try { execFileSync('git', ['cat-file', '-e', `${previous}^{commit}`], { cwd: root, stdio: 'ignore' }); return true; }
  catch { return false; }
})();
const skip = history ? false : 'needs the full git history (CI test job checks it out)';

const temp = mkdtempSync(join(tmpdir(), 'difm-notification-storage-'));
after(() => rmSync(temp, { recursive: true, force: true }));

// The previous build runs in its own process against the same file, as it would after a downgrade.
const driver = `
import { DatabaseSync } from 'node:sqlite';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { createSqliteNotificationStore, migrateNotifications } from './sqlite.ts';
const [file, client, work] = process.argv.slice(2);
const { sqliteClient } = await import(client);
const db = new DatabaseSync(file);
await migrateNotifications({ db, kernel: sqliteKernel({ source: sqliteClient({ db, file }) }) });
let next = Number(db.prepare("SELECT count(*) AS n FROM notifications_fenced_outbox").get().n);
const store = createSqliteNotificationStore({ db, outbox: {}, newId: () => 'delivery-' + ++next });
const results = JSON.parse(work).map(([method, input]) => store[method](input) ?? null);
process.stdout.write(JSON.stringify(results));
db.close();
`;
let extracted: string | undefined;
function previousSource() {
  if (extracted) return extracted;
  const source = join(temp, 'previous');
  mkdirSync(source);
  for (const name of ['migration', 'sqlite', 'types', 'fenced-outbox']) {
    writeFileSync(join(source, `${name}.ts`),
      execFileSync('git', ['show', `${previous}:packages/notifications/src/${name}.ts`], { cwd: root }));
  }
  writeFileSync(join(source, 'package.json'), '{"type":"module"}');
  writeFileSync(join(source, 'driver.ts'), driver);
  symlinkSync(resolve(import.meta.dirname, '../../node_modules'), join(source, 'node_modules'));
  return extracted = source;
}

type Call = [method: string, input?: unknown];

/** Open the database with the previous build's migration, then run the calls on its store. */
function previousBuild(file: string, calls: Call[] = []): unknown[] {
  const source = previousSource();
  return JSON.parse(execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--import',
    import.meta.resolve('tsx'), join(source, 'driver.ts'), file,
    fileURLToPath(new URL('./sqlite-client.ts', import.meta.url)), JSON.stringify(calls)],
  { cwd: source, encoding: 'utf8' })) as unknown[];
}

const channel = 'desktop';
const outbox = {} as FencedOutboxPort<DesktopNotification>;
const event = (id: string, at: number, severity: DesktopNotification['severity']): DesktopNotification =>
  ({ id, name: 'task-done', severity, at, title: id, body: 'Saved', target: { kind: 'task', id: 'task-1' } });

function ids() {
  let next = 0;
  return () => `delivery-${++next}`;
}

function currentStore(db: DatabaseSync, createId: () => string) {
  return createSqliteNotificationStore<DesktopNotification>({ db, createId, outbox, transaction: withSyncSqliteTransaction });
}

const kernelFor = (db: DatabaseSync, file: string) => sqliteKernel({ source: sqliteClient({ db, file }) });

function tables(db: DatabaseSync) {
  const rows = (sql: string) => db.prepare(sql).all().map((row) => ({ ...row }));
  return {
    schema: rows("SELECT type, name, tbl_name FROM sqlite_schema WHERE name LIKE '%notifications%' ORDER BY name"),
    columns: rows(`SELECT m.name AS tableName, c.* FROM sqlite_schema m JOIN pragma_table_info(m.name) c
      WHERE m.type = 'table' AND m.name LIKE '%notifications%' ORDER BY m.name, c.cid`),
    ledger: rows('SELECT * FROM difm_notifications_migrations ORDER BY 1'),
    events: rows('SELECT * FROM notifications_events ORDER BY id'),
    deliveries: rows('SELECT * FROM notifications_fenced_outbox ORDER BY id'),
    preferences: rows('SELECT * FROM notifications_preferences'),
  };
}

const readCalls: Call[] = [
  ['list', { channel, limit: 10 }], ['unreadCount', { channel }], ['urgent', { channel, limit: 10 }], ['getPreferences'],
  ['find', { channel, id: 'urgent' }], ['eventForDelivery', { channel, deliveryId: 'delivery-1' }],
];

function reads(store: NotificationStore<DesktopNotification>) {
  return [
    store.list({ channel, limit: 10 }), store.unreadCount({ channel }), store.urgent({ channel, limit: 10 }), store.getPreferences(),
    store.find({ channel, id: 'urgent' }), store.eventForDelivery({ channel, deliveryId: 'delivery-1' }),
  ];
}

test('notifications saved by the previous build are read unchanged and it can still open the database', { skip }, async () => {
  const file = join(temp, 'saved.db');
  const written = previousBuild(file, [
    ['record', { event: event('urgent', 2000, 'critical'), channels: [channel, 'paired'], now: 2000 }],
    ['record', { event: event('plain', 1000, 'normal'), channels: [channel], now: 1000 }],
    ['markRead', { channel, id: 'plain', at: 1500 }],
    ['putPreferences', { preferences: { triggers: {
      'task-waiting': true, 'task-done': false, 'task-failed': true, 'schedule-finished': true, 'approval-expiring': true,
    }, quietHours: { start: '22:00', end: '07:00' } } }],
    ...readCalls,
  ]);
  const savedReads = written.slice(-readCalls.length);

  let db = new DatabaseSync(file);
  const savedTables = tables(db);
  await migrateNotifications({ db, kernel: kernelFor(db, file) });
  const store = currentStore(db, ids());
  assert.deepEqual(tables(db), savedTables);
  assert.deepEqual(reads(store), savedReads);
  assert.equal(currentStore(db, () => 'delivery-current')
    .record({ event: event('later', 3000, 'high'), channels: [channel], now: 3000 }), true);
  db.close();

  const [listed, recorded] = previousBuild(file, [
    ['list', { channel, limit: 10 }],
    ['record', { event: event('after-downgrade', 4000, 'low'), channels: [channel], now: 4000 }],
  ]);
  assert.deepEqual((listed as { event: { id: string } }[]).map(({ event: saved }) => saved.id), ['later', 'urgent', 'plain']);
  assert.equal(recorded, true);
  db = new DatabaseSync(file);
  assert.equal(currentStore(db, ids()).find({ channel, id: 'after-downgrade' })?.title, 'after-downgrade');
  db.close();
});

test('a database created by this build opens in the previous one with the same tables and migrations', { skip }, async () => {
  const shape = (file: string) => {
    const db = new DatabaseSync(file);
    const { schema, columns } = tables(db);
    const ledger = db.prepare('SELECT * FROM difm_notifications_migrations ORDER BY 1').all()
      .map((row) => ({ ...row, applied_at: undefined }));
    db.close();
    return { schema, columns, ledger };
  };
  const current = join(temp, 'new.db');
  const db = new DatabaseSync(current);
  await migrateNotifications({ db, kernel: kernelFor(db, current) });
  db.close();
  const before = join(temp, 'old.db');
  previousBuild(before);
  assert.deepEqual(shape(current), shape(before));
  previousBuild(current);
  assert.deepEqual(shape(current), shape(before));
});
