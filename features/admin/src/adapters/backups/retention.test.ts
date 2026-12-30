import assert from 'node:assert/strict';
import { join } from 'node:path';
import { rename, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { defaultBackupRetention, type AutomaticBackupInterval } from '@difm/contracts';
import { createSqliteBackupFixture } from '../../testing/backups.ts';
import { backupFileName } from './archive.ts';
import { expiredBackups } from './retention.ts';
import { restorePaths } from './restore.ts';
import { saveBackupSchedule } from './schedule.ts';
import { startWorkspaceBackups } from './service.ts';

function automatic(days: number, interval: AutomaticBackupInterval = 'daily') {
  const createdAt = new Date(Date.now() - days * 86_400_000).toISOString();
  return { id: backupFileName(createdAt, false, interval), createdAt, encrypted: false, bytes: 1 };
}

test('the default caps apply independently and keep the latest successful capture after a clock change', () => {
  const latest = automatic(0);
  const daily = Array.from({ length: 8 }, (_, i) => automatic(-8 + i));
  const weekly = Array.from({ length: 6 }, (_, i) => automatic(i * 7 + 7, 'weekly'));
  assert.deepEqual(expiredBackups([...daily, ...weekly, latest], latest, defaultBackupRetention),
    [...daily.slice(6), ...weekly.slice(4)].map(({ id }) => id));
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
    const weekly = automatic(30, 'weekly');
    const legacy = old.id.replace('-automatic-daily.', '-automatic.');
    for (const id of [old.id, weekly.id, legacy]) await writeFile(join(root, id), 'fixture');
    if (failure) await rename(join(userData, 'app.db'), join(userData, 'unavailable'));
    await saveBackupSchedule(root, { interval: 'daily', nextAt: new Date(0).toISOString(), retention: { daily: 1, weekly: 2 } });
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
      assert.deepEqual(index.retention, { daily: 1, weekly: 2 });
      for (const id of [local.id, encrypted.id, weekly.id, legacy]) assert.ok(ids.includes(id));
      assert.equal(ids.length, 5);
      if (!failure) assert.ok(ids.some((id) => id.endsWith('-automatic-daily.difmbackup')));
    } finally { await service.close(); }
  });
}
