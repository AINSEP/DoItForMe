import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import { CommandRefusal, CommandRegistry } from '@difm/commands';
import type { AppValues } from '../app-values.ts';
import { registerExampleCommands } from './examples.ts';
import { userCall, type CommandCaller } from './service.ts';

function setup(initial: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(initial));
  const values = {
    read: ({ key }: { key: string }) => store.get(key),
    set: ({ key, value }: { key: string; value: unknown }) => { store.set(key, value); },
    restore: ({ entries }: { entries: [string, unknown][] }) => {
      for (const [key, value] of entries) { if (value === undefined) store.delete(key); else store.set(key, value); }
    },
    setAll: ({ entries }: { entries: [string, unknown][] }) => { for (const [key, value] of entries) store.set(key, value); },
  } as AppValues;
  let changes = 0;
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true });
  registerExampleCommands({ registry, values, changed: () => { changes++; } });
  return { registry, store, changes: () => changes, call: (id: string, input: unknown) => registry.invoke(id, input, userCall()) };
}

it('lists pages with captions and one page with labeled examples that are not user data', async () => {
  const { call } = setup({ examplesShown: { memory: true } });
  const all = await call('examples.list', {}) as { pages: { page: string; shown: boolean }[] };
  assert.ok(all.pages.some(({ page, shown }) => page === 'memory' && shown));
  assert.ok(all.pages.some(({ page, shown }) => page === 'action-items' && !shown));
  const items = await call('examples.list', { page: 'inbox' }) as { page: string; caption: string; examplesNotUserData: string; items: { request: string }[] };
  assert.equal(items.page, 'work-inbox');
  assert.ok(items.caption && items.items.length > 0 && items.items.every(({ request }) => request));
  assert.match(items.examplesNotUserData, /not the user's data/u);
});

it('saves shown per page without dropping other pages, and refuses pages without examples', async () => {
  const { call, store, changes } = setup({ examplesShown: { tasks: true } });
  assert.deepEqual(await call('examples.show', { page: 'memory', shown: true }), { page: 'memory', shown: true });
  assert.deepEqual(store.get('examplesShown'), { tasks: true, memory: true });
  assert.equal(changes(), 1);
  await assert.rejects(call('examples.show', { page: 'settings', shown: true }), CommandRefusal);
  assert.deepEqual(store.get('examplesShown'), { tasks: true, memory: true });
});
