import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandRefusal, defineCommand, type Caller, type Command } from '@difm/commands';
import type { FileFolder } from '@difm/contracts/files';
import type { FilesRegistry } from '../adapters/files/ports.js';
import type { FilesService } from '../adapters/files/service.js';
import { registerFilesCommands, type FilesCommandPorts } from './files.js';

const caller: Caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' };
const folder = (id: string, name: string, parentId: string | null = null): FileFolder => ({ id, name, parentId, created: 0, updated: 0 });

/** Registers the files commands over an in-memory folder tree and returns files.list. */
function listCommand(folders: FileFolder[]) {
  const commands = new Map<string, Command<Caller>>();
  const registry: FilesRegistry<Caller> = { register: (command) => { commands.set(command.info.id, command); } };
  const service = {
    folders: { list: () => folders },
    snapshot: () => ({ folders, items: [] }),
  } as unknown as FilesService;
  const ports: FilesCommandPorts<Caller> = {
    registry, command: defineCommand<Caller>(), service,
    navigate: () => undefined, turnScope: () => undefined,
    download: async () => false, importPaths: async () => ({ imported: 0, failed: [] }),
    absolutePath: () => true, basename: (value) => value,
    view: () => ({ sort: 'name', direction: 'asc', sheetHeight: 40, inspector: 'hidden', panel: 'hidden' }),
    read: async () => undefined, preview: async () => ({}),
  };
  registerFilesCommands(ports);
  const list = commands.get('files.list');
  if (!list) throw new Error('files.list is not registered');
  return async (input: Record<string, unknown>) => {
    const { output } = await list.prepare(input, caller).apply();
    return output as { folder: { id: string; path: string } | null };
  };
}

test('files.list resolves a folder by its unique name', async () => {
  const list = listCommand([folder('pilot', 'Pilot Workspace'), folder('incoming', 'Incoming Handoff', 'pilot'), folder('archive', 'Archive')]);
  assert.deepEqual((await list({ path: 'Incoming Handoff' })).folder, { id: 'incoming', path: 'Pilot Workspace/Incoming Handoff' });
});

test('files.list refuses an ambiguous folder name with the candidate paths', async () => {
  const list = listCommand([
    folder('pilot', 'Pilot Workspace'), folder('incoming', 'Incoming Handoff', 'pilot'),
    folder('archive', 'Archive'), folder('older', 'Incoming Handoff', 'archive'),
  ]);
  await assert.rejects(list({ path: 'Incoming Handoff' }), (error: unknown) => {
    assert.ok(error instanceof CommandRefusal);
    assert.equal(error.code, 'INPUT');
    assert.match(error.reason ?? '', /Pilot Workspace\/Incoming Handoff/u);
    assert.match(error.reason ?? '', /Archive\/Incoming Handoff/u);
    return true;
  });
});

test('files.list resolves a folder by its full path', async () => {
  const list = listCommand([folder('pilot', 'Pilot Workspace'), folder('incoming', 'Incoming Handoff', 'pilot'), folder('older', 'Incoming Handoff')]);
  assert.equal((await list({ path: 'Pilot Workspace/Incoming Handoff' })).folder?.id, 'incoming');
  assert.equal((await list({ path: '/pilot workspace/incoming handoff/' })).folder?.id, 'incoming');
});

const archives = [
  folder('root-archive', 'Archive'), folder('projects', 'Projects'),
  folder('nested-archive', 'Archive', 'projects'),
];

test('files.list reports root and nested candidates for a bare folder name', async () => {
  const list = listCommand(archives);
  await assert.rejects(list({ path: 'archive' }), {
    code: 'INPUT', reason: /\/Archive, \/Projects\/Archive.*folderId/u,
  });
});

test('files.list resolves an explicit root path with a nested namesake', async () => {
  const list = listCommand(archives);
  assert.deepEqual((await list({ path: '/Archive' })).folder, { id: 'root-archive', path: 'Archive' });
});

test('files.list requires a full match for a path with an outer slash', async () => {
  const list = listCommand([folder('projects', 'Projects'), folder('nested', 'Missing', 'projects')]);
  for (const path of ['/Missing', '/Missing/', 'Missing/']) {
    await assert.rejects(list({ path }), { code: 'INPUT', reason: `Folder "${path}" is unavailable.` });
  }
});
