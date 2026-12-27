import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { ChatRunCaller } from '@difm/contracts';
import { bindMessagingSettingsCommands } from '@difm/messaging-notify/tools';

const input = { id: 'telegram', action: 'unpair' };
const agent = { actor: 'agent', origin: 'ai-run', scope: 'other', turn: 'turn' } as const;

function setup(answer: boolean) {
  const cards: ({ title: string; detail?: string } | undefined)[] = [];
  const requests: unknown[] = [];
  const registry = new CommandRegistry<ChatRunCaller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ preview }) => { cards.push(preview); return answer; } });
  const settings = { disconnectRevision: () => 'paired', label: () => 'Telegram · @owner_bot', configure: async (request: unknown) => { requests.push(request); return {}; } };
  bindMessagingSettingsCommands({ settings } as unknown as Parameters<typeof bindMessagingSettingsCommands>[0])
    .forEach((entry) => registry.register(entry));
  return { registry, cards, requests };
}

test('messaging.unpair: a declined assistant call shows a card and keeps the pairing', async () => {
  const { registry, cards, requests } = setup(false);
  await assert.rejects(registry.invoke('messaging.unpair', input, agent));
  assert.deepEqual(cards.map((card) => [card?.title, card?.detail]), [['Remove paired recipient?', 'Telegram · @owner_bot']]);
  assert.deepEqual(requests, []);
});

test('messaging.unpair: a confirmed assistant call removes the pairing', async () => {
  const { registry, requests } = setup(true);
  await registry.invoke('messaging.unpair', input, agent);
  assert.deepEqual(requests, [input]);
});
