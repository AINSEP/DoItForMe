import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { ChatRunCaller } from '@difm/contracts';
import { bindPackageCommands } from '@difm/extensions/tools';

const agent = { actor: 'agent', origin: 'ai-run', scope: 'other', turn: 'turn' } as const;
const record = { name: 'Weather watcher', root: 'r', digest: 'd', version: '1', enabled: true };

for (const id of ['plugin.remove', 'plugin.trashData']) {
  test(id + ': the card calls the plugin by its name, not its id', async () => {
    const cards: string[] = [];
    const registry = new CommandRegistry<ChatRunCaller>({ newId: randomUUID, now: Date.now, log: () => {},
      approve: async ({ preview }) => { cards.push(preview?.detail ?? ''); return false; } });
    bindPackageCommands({ registry, mcp: {}, changed: () => {}, setup: {},
      packages: { get: () => record, find: () => record } } as never);
    await assert.rejects(registry.invoke(id, { id: 'wx-plugin-7' }, agent));
    assert.match(cards[0] ?? '', /Weather watcher/u);
    assert.doesNotMatch(cards[0] ?? '', /wx-plugin-7/u);
  });
}
