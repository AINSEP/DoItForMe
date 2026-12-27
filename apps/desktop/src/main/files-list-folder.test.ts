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

type Listed = { folder: { path: string } | null; folders: { path: string }[]; items: { name: string }[] };

function list(input: Record<string, unknown>, items: Record<string, unknown>[] = []) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  registerFilesCommands({
    registry, command, navigate: () => {}, turnScope: () => ({}), service: { snapshot: () => ({ folders, items }),
      folders: { list: () => folders, folder: (id: string) => folders.find((found) => found.id === id) } } as never,
    view: () => ({} as never), read: async () => undefined, preview: async () => ({}), absolutePath: path.isAbsolute, basename: path.basename,
    importPaths: async () => ({ imported: 0, failed: [] }), download: async () => true,
  });
  return registry.invoke('files.list', input, caller) as Promise<Listed>;
}

test('files.list accepts the plain name of the only folder that has it', async () => {
  assert.equal((await list({ path: 'taxes' })).folder?.path, 'Work/Taxes');
});

test('files.list refuses a name that several folders have and lists their full paths', async () => {
  await assert.rejects(list({ path: 'Receipts' }), (error: Error) => /Work\/Receipts/u.test(error.message) && /Home\/Receipts/u.test(error.message));
});

test('a full path match wins over a shared plain name', async () => {
  assert.equal((await list({ path: 'Archive' })).folder?.path, 'Archive');
  assert.equal((await list({ path: '/work/receipts/' })).folder?.path, 'Work/Receipts');
});

test('files.list still refuses an unknown folder and a partial path', async () => {
  await assert.rejects(list({ path: 'Missing' }), /This folder is unavailable/u);
  await assert.rejects(list({ path: 'Nowhere/Taxes' }), /This folder is unavailable/u);
});

const item = (name: string, parent: number | null) => ({
  key: `library:${name}`, name, kind: 'file', tags: [], folderId: parent && `00000000-0000-4000-8000-00000000000${parent}`,
});
const items = [item('receipt-loose.txt', null), item('receipt-work.txt', 3), item('receipt-home.txt', 4), item('other.txt', 3)];
const names = (listed: Listed) => ({ folders: listed.folders.map((found) => found.path).sort(), items: listed.items.map((found) => found.name).sort() });

test('a search by name alone looks in every folder', async () => {
  assert.deepEqual(names(await list({ query: 'receipt' }, items)), {
    folders: ['Home/Receipts', 'Work/Receipts'], items: ['receipt-home.txt', 'receipt-loose.txt', 'receipt-work.txt'],
  });
});

test('everywhere false keeps a search by name at the top level', async () => {
  assert.deepEqual(names(await list({ query: 'receipt', everywhere: false }, items)), { folders: [], items: [] });
  assert.deepEqual(names(await list({ query: 'work', everywhere: false }, items)), { folders: ['Work'], items: [] });
});

test('a named folder keeps a search inside that folder', async () => {
  const inside = { folders: [], items: ['receipt-work.txt'] };
  assert.deepEqual(names(await list({ query: 'receipt', path: 'Work/Receipts' }, items)), inside);
  assert.deepEqual(names(await list({ query: 'receipt', folderId: folders[2]!.id }, items)), inside);
  assert.deepEqual(names(await list({ query: 'receipt', path: 'Work' }, items)), { folders: ['Work/Receipts'], items: [] });
});

test('without a query the top level lists only its own folders', async () => {
  for (const input of [{}, { query: '   ' }]) {
    assert.deepEqual(names(await list(input, items)), { folders: ['Archive', 'Home', 'Work'], items: [] });
  }
});
