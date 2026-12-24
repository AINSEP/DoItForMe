import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { registerFilesCommands } from '@difm/library-media/tools';
import { command, type CommandCaller } from './commands/service.ts';

const caller: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn' };
const folder = (id: number, name: string, parent?: number) => ({
  id: `00000000-0000-4000-8000-00000000000${id}`, name, parentId: parent ? `00000000-0000-4000-8000-00000000000${parent}` : null,
});
const folders = [
  folder(1, 'Work'), folder(2, 'Home'), folder(3, 'Receipts', 1), folder(4, 'Receipts', 2), folder(5, 'Taxes', 1),
  folder(6, 'Archive'), folder(7, 'Archive', 1),
];

function list(input: { path: string }) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  registerFilesCommands({
    registry, command, navigate: () => {}, turnScope: () => ({}), service: { snapshot: () => ({ folders, items: [] }),
      folders: { list: () => folders } } as never,
    view: () => ({} as never), read: async () => undefined, preview: async () => ({}), absolutePath: path.isAbsolute, basename: path.basename,
    importPaths: async () => ({ imported: 0, failed: [] }), download: async () => true,
  });
  return registry.invoke('files.list', input, caller) as Promise<{ folder: { path: string } }>;
}

test('files.list accepts the plain name of the only folder that has it', async () => {
  assert.equal((await list({ path: 'taxes' })).folder.path, 'Work/Taxes');
});

test('files.list refuses a name that several folders have and lists their full paths', async () => {
  await assert.rejects(list({ path: 'Receipts' }), (error: Error) => /Work\/Receipts/u.test(error.message) && /Home\/Receipts/u.test(error.message));
});

test('a full path match wins over a shared plain name', async () => {
  assert.equal((await list({ path: 'Archive' })).folder.path, 'Archive');
  assert.equal((await list({ path: '/work/receipts/' })).folder.path, 'Work/Receipts');
});

test('files.list still refuses an unknown folder and a partial path', async () => {
  await assert.rejects(list({ path: 'Missing' }), /This folder is unavailable/u);
  await assert.rejects(list({ path: 'Nowhere/Taxes' }), /This folder is unavailable/u);
});
