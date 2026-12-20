import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CommandRegistry, type Approval } from '@difm/commands';
import { registerFilesCommands } from '@difm/library-media/tools';
import { test } from 'node:test';
import { command, type CommandCaller } from './commands/service.ts';
import { bindLibraryFileActions } from './composition/bridges/library-files.ts';
import { bindDownloads } from './downloads.ts';

const id = '11111111-1111-4111-8111-111111111111';
const key = 'library:' + id;
const caller: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn' };

function filesFixture(download: (id: string, automatic: boolean) => Promise<boolean>,
  approve: (approval: Approval) => Promise<boolean> = async () => assert.fail('Navigation must not ask for approval.')) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve });
  const calls: string[] = [];
  const scope = {};
  registerFilesCommands({
    registry, command, navigate: (href) => { calls.push(href); }, backInHistory: (fallback) => { calls.push('history:' + fallback); },
    turnScope: () => scope, service: { itemRevision: () => ({ id, name: 'Agreement.pdf' }), find: () => ({ id, key, folderId: id, name: 'Agreement.pdf', libraryId: id }),
      folders: { list: () => [{ id }] } } as never,
    view: () => ({} as never), read: async () => undefined, preview: async () => ({}), absolutePath: path.isAbsolute, basename: path.basename,
    importPaths: async () => ({ imported: 0, failed: [] }), download,
  });
  return { registry, calls };
}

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
  const { registry } = filesFixture(async (target, automatic) => {
    assert.equal(automatic, true);
    assert.equal(target, id);
    assert.equal(approvals, 1);
    await downloads.save({ name: 'Agreement.pdf', write: (file) => writeFile(file, 'synthetic download', { flag: 'wx' }) });
    return true;
  }, async ({ command }) => { assert.equal(command, 'files.download'); approvals++; return true; });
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
});

test('files.back uses history with the right Viewer fallback and still supports explicit folder navigation', async () => {
  const { registry, calls } = filesFixture(async () => assert.fail('Navigation must not download a file.'));
  await registry.invoke('files.back', { fromViewer: true, fallback: 'pdfs' }, caller);
  assert.deepEqual(calls, ['history:#/pdfs']);
  await registry.invoke('files.back', { folderId: null }, caller);
  assert.deepEqual(calls, ['history:#/pdfs', '#/folders']);
  const fallback = '#/folders?' + new URLSearchParams({ folder: id, item: key });
  await registry.invoke('files.open', { key, target: 'viewer' }, caller);
  assert.deepEqual(await registry.invoke('files.back', {}, caller), { fallback, history: true });
  assert.deepEqual(calls.slice(2), [fallback + '&tab=viewer', 'history:' + fallback]);
});

test('browser chat download refuses with desktop recovery guidance without using a native dialog or the blob', async () => {
  const actions = bindLibraryFileActions({
    library: { get: () => ({ name: 'Agreement.pdf' }) } as never,
    files: { blobPath: () => assert.fail('The browser must not read the blob for an automatic download.') } as never,
    tasks: {} as never, dialog: {} as never, getWindow: () => assert.fail('Chat must not open a native dialog.'),
  });
  await assert.rejects(actions.export({ id, automatic: true }), {
    code: 'INPUT', message: '[INPUT] Open the desktop app to download this file directly from chat.',
  });
});
