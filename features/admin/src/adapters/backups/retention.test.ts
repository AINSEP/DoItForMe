import assert from 'node:assert/strict';
import { join } from 'node:path';
import { rename, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { createSqliteBackupFixture } from '../../testing/backups.ts';
import { backupFileName } from './archive.ts';
import { expiredBackups } from './retention.ts';
import { restorePaths } from './restore.ts';
import { saveBackupSchedule } from './schedule.ts';
import { startWorkspaceBackups } from './service.ts';

function automatic(days: number) {
  const createdAt = new Date(Date.now() - days * 86_400_000).toISOString();
  return { id: backupFileName(createdAt, false, true), createdAt, encrypted: false, bytes: 1 };
}

function retained(ages: number[]) {
  const latest = automatic(0);
  const records = [latest, ...ages.map(automatic)];
  const expired = new Set(expiredBackups(records, latest));
  return [0, ...ages].filter((_, index) => !expired.has(records[index]?.id ?? ''));
}

test('one archive can cover multiple targets across gaps', () => {
  assert.deepEqual(retained([]), [0]);
  assert.deepEqual(retained([3, 8, 13, 33, 45]), [0, 3, 13, 33]);
});

test('a backward clock jump preserves the successful copy and the newest timestamp', () => {
  assert.deepEqual(retained([-7, -3, 1, 5, 6, 14]), [0, -7, 1, 5, 14]);
});

test('a dense history keeps the closest copy at each age', () => {
  assert.deepEqual(retained(Array.from({ length: 400 }, (_, i) => (i + 1) / 4)), [0, 1, 2, 5, 14, 30]);
});

for (const failure of [false, true]) {
  test(failure ? 'a failed capture deletes nothing' : 'only successful automatic captures prune marked copies', async (t) => {
    const fixture = await createSqliteBackupFixture();
    t.after(fixture.close);
    const { userData, backups } = fixture;
    const { root } = restorePaths(userData);
    const local = await backups.create();
    const encrypted = await backups.create('test-passphrase');
    await backups.close();
    const old = automatic(90);
    const monthly = automatic(30);
    for (const { id } of [old, monthly]) await writeFile(join(root, id), 'fixture');
    if (failure) await rename(join(userData, 'app.db'), join(userData, 'unavailable'));
    await saveBackupSchedule(root, { interval: 'daily', nextAt: new Date(0).toISOString() });
    const done = Promise.withResolvers<void>();
    const service = await startWorkspaceBackups({ userData, env: {}, changed: done.resolve,
      backupConditions: () => ({ idleSeconds: 180, onBattery: false }),
      report: ({ operation, error }) => {
        if (!failure || operation !== 'admin.backup.automatic') done.reject(error);
      } });
    try {
      await done.promise;
      const index = await service.list();
      const ids = index.backups.map(({ id }) => id);
      assert.equal(Boolean(index.schedule.failed), failure);
      assert.equal(ids.includes(old.id), failure);
      for (const record of [local, encrypted, monthly]) assert.ok(ids.includes(record.id));
      assert.equal(ids.length, 4);
      if (!failure) assert.ok(ids.some((id) => id !== monthly.id && id.endsWith('-automatic.difmbackup')));
    } finally { await service.close(); }
  });
}
