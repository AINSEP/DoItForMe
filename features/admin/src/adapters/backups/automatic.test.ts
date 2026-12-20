import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { transaction } from '@difm/storage/transaction';
import { createSqliteBackupFixture } from '../../testing/backups.ts';
import { recoverWorkspaceRestore, restorePaths } from './restore.ts';
import { canStartAutomaticBackup, saveBackupSchedule } from './schedule.ts';
import { startWorkspaceBackups } from './service.ts';

test('due work waits for idle, external power and no staged restore', async (t) => {
  const fixture = await createSqliteBackupFixture();
  t.after(fixture.close);
  const { pending } = restorePaths(fixture.userData);
  const conditions = { idleSeconds: 179, onBattery: false };
  const ready = () => canStartAutomaticBackup(pending, () => conditions);
  assert.equal(await ready(), false);
  conditions.idleSeconds++;
  conditions.onBattery = true;
  assert.equal(await ready(), false);
  conditions.onBattery = false;
  assert.equal(await ready(), true);
  const { id } = await fixture.backups.create();
  await fixture.backups.restore({ id });
  assert.equal(await ready(), false);
  await fixture.backups.cancelRestore();
  assert.equal(await ready(), true);
});

test('a live WAL database restores with complete transactions and passes integrity checks', async (t) => {
  const fixture = await createSqliteBackupFixture();
  t.after(fixture.close);
  const { backups, userData } = fixture;
  const file = join(userData, 'app.db');
  const writer = new DatabaseSync(file);
  let writes = 0;
  const write = () => {
    transaction(writer, () => writer.exec("INSERT INTO app_settings VALUES ('a'), ('b')"), 'deferred');
    writes++;
  };
  const capture = async () => {
    writer.exec('PRAGMA journal_mode = WAL; CREATE TABLE pages AS SELECT zeroblob(2097152) AS data');
    write();
    const timer = setInterval(() => { if (writes < 20) write(); }, 2);
    try {
      const record = await backups.create();
      writer.exec('DELETE FROM app_settings');
      return record;
    }
    finally { clearInterval(timer); }
  };
  const record = await capture().finally(() => writer.close());
  assert.ok(writes > 1);
  await backups.restore({ id: record.id });
  await backups.close();
  await recoverWorkspaceRestore(userData, ({ error }) => { throw error; });
  const restored = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(restored.prepare('PRAGMA integrity_check').get()?.['integrity_check'], 'ok');
    const rows = Number(restored.prepare('SELECT count(*) AS total FROM app_settings').get()?.['total']);
    assert.ok(rows >= 2 && rows <= writes * 2);
    assert.equal(rows % 2, 0);
  } finally { restored.close(); }
});


test('a due automatic backup keeps large SQLite integrity checks off the host thread', async (t) => {
  const fixture = await createSqliteBackupFixture();
  t.after(fixture.close);
  const { userData, backups } = fixture;
  await backups.close();
  const db = new DatabaseSync(join(userData, 'app.db'));
  try {
    db.exec('CREATE TABLE pages AS SELECT zeroblob(64 * 1024 * 1024) AS data');
  } finally { db.close(); }

  const prepare = DatabaseSync.prototype.prepare;
  t.mock.method(DatabaseSync.prototype, 'prepare', function (this: DatabaseSync, sql: string) {
    assert.doesNotMatch(sql, /integrity_check/iu, 'SQLite integrity scan ran on the host thread');
    return prepare.call(this, sql);
  });

  const { root } = restorePaths(userData);
  await saveBackupSchedule(root, { interval: 'daily', nextAt: new Date(0).toISOString() });
  const done = Promise.withResolvers<void>();
  const service = await startWorkspaceBackups({
    userData, env: {}, changed: done.resolve,
    backupConditions: () => ({ idleSeconds: 180, onBattery: false }),
    report: ({ error }) => done.reject(error),
  });
  try {
    await done.promise;
    const { backups: [record], schedule } = await service.list();
    assert.ok(record?.id.endsWith('-automatic-daily.difmbackup'));
    assert.ok(record.bytes > 64 * 1024 * 1024);
    assert.equal(schedule.failed, undefined);
  } finally { await service.close(); }
});
