import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { basename, isAbsolute } from 'node:path';
import test from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { registerFilesCommands } from '@difm/library-media/tools';
import { createTrashService } from '@difm/admin/adapters';
import { command, userCall } from './commands/service.ts';
import { openDesktopFileFolders } from './composition/bridges/library-files-storage.ts';

async function library(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const trash = createTrashService({ db, changed() {}, retention: () => 'never' });
  const folders = await openDesktopFileFolders({ db, file: ':memory:', trash, changed() {} });
  const registry = new CommandRegistry({ newId: randomUUID, now: Date.now, log() {}, approve: async () => true });
  registerFilesCommands({ registry, command, basename, absolutePath: isAbsolute, service: { folders } });
  const call = (method, input) => registry.invoke('files.folder.' + method, input, userCall());
  return { call, folders, trash };
}

test('creating a path twice ignores case and separators while a separate named folder gets a distinct name', async (t) => {
  const { call, folders } = await library(t);
  const first = await call('create', { path: 'Travel/Maps' });
  const second = await call('create', { path: 'travel//maps/' });
  assert.equal(second.id, first.id);
  assert.equal(second.created, false);
  const extra = await call('create', { name: 'Maps', parentId: first.parentId });
  assert.notEqual(extra.name, 'Maps');
  assert.equal(folders.list().length, 3);
});

test('moving a parent into its own subtree refuses the change and keeps both folders accessible', async (t) => {
  const { call, folders } = await library(t);
  const child = await call('create', { path: 'Travel/Maps' });
  await assert.rejects(call('move', { id: child.parentId, parentId: child.id }), /inside itself/u);
  assert.equal(folders.folder(child.id).parentId, child.parentId);
  assert.equal(folders.folder(child.parentId).parentId, null);
});

test('restoring a parent recovers its nested file placements and purging it preserves other placements', async (t) => {
  const { call, folders, trash } = await library(t);
  const child = await call('create', { path: 'Travel/Maps' });
  const other = await call('create', { name: 'Saved' });
  const key = 'note:' + randomUUID();
  folders.place([key], child.id, null);
  folders.place([key], other.id, null);
  const locations = () => folders.placements().get(key).map(({ folderId }) => folderId).sort();
  const remove = () => folders.remove([child.parentId], { actor: 'user' });
  remove();
  assert.deepEqual(locations(), [other.id]);
  trash.restore([trash.idFor('fileFolder', child.parentId)]);
  assert.deepEqual(locations(), [child.id, other.id].sort());
  remove();
  trash.purge([trash.idFor('fileFolder', child.parentId)]);
  assert.deepEqual(locations(), [other.id]);
  assert.deepEqual(folders.list().map(({ id }) => id), [other.id]);
});
