import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CommandRegistry } from '@difm/commands';
import { registerFilesCommands } from '@difm/library-media/tools';
import { test } from 'node:test';
import { command, type CommandCaller } from './commands/service.ts';
import { bindDownloads } from './downloads.ts';

const id = '11111111-1111-4111-8111-111111111111';
const key = 'library:' + id;
const caller: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn' };

test('one chat approval saves to Downloads, preserves an existing file, reveals and opens the completed folder', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'difm-downloads-'));
  t.after(async () => rm(directory, { recursive: true, force: true }));
  const reveals: string[] = [];
  const folders: string[] = [];
  let changes = 0;
  const downloads = bindDownloads({
    directory, reveal: (file) => reveals.push(file), changed: () => changes++,
    openFolder: async (folder) => { folders.push(folder); return ''; },
  });
  const original = downloads.defaultPath('Agreement.pdf');
  await writeFile(original, 'existing');
  let approvals = 0;
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ command }) => { assert.equal(command, 'files.download'); approvals++; return true; } });
  const calls: string[] = [];
  registerFilesCommands({
    registry, command, navigate: (href) => { calls.push(href); }, backInHistory: (fallback) => { calls.push('history:' + fallback); },
    turnScope: () => undefined, service: { find: () => ({ name: 'Agreement.pdf', libraryId: id }) } as never,
    view: () => ({} as never), read: async () => undefined, preview: async () => ({}), absolutePath: path.isAbsolute, basename: path.basename,
    importPaths: async () => ({ imported: 0, failed: [] }),
    download: async (target, automatic) => {
      assert.equal(automatic, true);
      assert.equal(target, id);
      assert.equal(approvals, 1);
      await downloads.save({ name: 'Agreement.pdf', write: (file) => writeFile(file, 'synthetic download', { flag: 'wx' }) });
      return true;
    },
  });
  const run = () => registry.invoke('files.download', { key }, caller);
  assert.deepEqual(await Promise.all([run(), run()]), [true, true]);
  assert.equal(await run(), true);
  assert.equal(approvals, 1);
  assert.equal(await readFile(original, 'utf8'), 'existing');
  const latest = downloads.latest();
  assert.equal(latest?.path, path.join(directory, 'Agreement (1).pdf'));
  assert.deepEqual(reveals, [latest?.path]);
  assert.equal(changes, 1);
  assert.equal(await downloads.openFolder({ id: latest?.id }), true);
  assert.deepEqual(folders, [directory]);
  await assert.rejects(downloads.openFolder({ id: randomUUID() }), /no recent completed download/u);
  await registry.invoke('files.back', { fromViewer: true, fallback: 'pdfs' }, caller);
  assert.deepEqual(calls, ['history:#/pdfs']);
  await registry.invoke('files.back', { folderId: null }, caller);
  assert.deepEqual(calls, ['history:#/pdfs', '#/folders']);
});
