import { CommandRegistry } from '@difm/commands';
import { registerBackupCommands } from '../../tools/backups.ts';
import assert from 'node:assert/strict';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createSqliteBackupFixture } from '../../testing/backups.ts';
import { restorePaths } from './restore.ts';
import { startWorkspaceBackups } from './service.ts';

test('only new workspaces default to daily, preserving saved and legacy schedules', async (t) => {
  const fixture = await createSqliteBackupFixture();
  t.after(fixture.close);
  const { userData, backups } = fixture;
  const initial = (await backups.list()).schedule;
  assert.equal(initial.interval, 'daily');
  assert.ok(initial.nextAt && Date.parse(initial.nextAt) > Date.now());
  await backups.close();
  const reopen = () => startWorkspaceBackups({ userData, env: {}, changed: () => {} });
  const saved = await reopen();
  try {
    assert.deepEqual((await saved.list()).schedule, initial);
    await saved.schedule('off');
  } finally { await saved.close(); }
  const disabled = await reopen();
  try { assert.equal((await disabled.list()).schedule.interval, 'off'); }
  finally { await disabled.close(); }
  await unlink(join(restorePaths(userData).root, 'schedule.json'));
  const legacy = await reopen();
  try { assert.equal((await legacy.list()).schedule.interval, 'off'); }
  finally { await legacy.close(); }
});

test('the agent can read the initial daily schedule and change it through the registry', async (t) => {
  const fixture = await createSqliteBackupFixture();
  t.after(fixture.close);
  const registry = new CommandRegistry({
    newId: () => crypto.randomUUID(), now: Date.now, log: () => {}, approve: async () => true,
  });
  registerBackupCommands({ registry, backups: fixture.backups, saveFile: async () => undefined, pickFile: async () => undefined });
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'workspace', turn: 'backup' } as const;
  const list = () => registry.invoke('workspace.backup.list', {}, caller);
  assert.deepEqual(await list(), await fixture.backups.list());
  await registry.invoke('workspace.backup.schedule', { interval: 'weekly' }, caller);
  assert.equal((await fixture.backups.list()).schedule.interval, 'weekly');
  assert.deepEqual(await list(), await fixture.backups.list());
});
