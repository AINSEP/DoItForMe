import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { libraryCommands } from './composition/slices/library-media.ts';

test('only interactive desktop chat finds and reads an unshared Library upload without a grant', async () => {
  const id = crypto.randomUUID();
  const item = { id, name: 'Private.png', kind: 'image', mime: 'image/png', size: 10, source: 'upload', shared: false, tags: [], created: 'today' };
  const library = { get: () => item, links: () => [], list: ({ visibleToChat }: { visibleToChat?: unknown }) =>
    ({ items: visibleToChat ? [] : [item], more: false }) };
  const full = { toolProfile: 'full', libraryChatId: 'chat' };
  let scope: object = full;
  const registry = new CommandRegistry<CommandCaller>({ newId: () => crypto.randomUUID(), now: Date.now, log: () => {},
    approve: async () => assert.fail('Unexpected approval for a read') });
  const tools = libraryCommands({ library: { library }, scopeOf: () => scope } as unknown as Parameters<typeof libraryCommands>[0]);
  for (const tool of tools) registry.register(tool);
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run',
    tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } } } as CommandCaller;
  const search = async () => (await registry.invoke('library.search', {}, caller) as { items: unknown[] }).items;
  const read = () => registry.invoke('library.get', { reference: 'LIB:' + id }, caller);
  assert.equal((await search()).length, 1);
  assert.equal((await read() as { name: string }).name, item.name);
  for (scope of [{ ...full, phone: {} }, { ...full, task: {} }, { ...full, scheduled: true },
    { ...full, channelMessage: true }, { libraryChatId: 'chat' }]) {
    assert.deepEqual(await search(), []);
    await assert.rejects(read, /unavailable/u);
  }
});
