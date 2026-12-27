import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { ChatRunCaller } from '@difm/contracts';
import { bindMessageDraftTools, bindMessageTools } from '@difm/messaging-notify/tools';
import { bindExternalConfirmation } from './composition/bridges/extensions-adapters.ts';

const signal = new AbortController().signal;
const tool = { context: { principal: { id: 'desktop-operator' }, signal, run: { id: 'run' } } };
const draft = { id: 'draft-1', channel: 'telegram', text: 'Running late', files: [], revision: 1, state: 'draft', pairingId: 'peer', updatedAt: 0 };

async function sendCard(id: string, input: unknown) {
  const cards: { danger?: boolean; rememberKey?: string }[] = [];
  const sent: unknown[] = [];
  const approveSend = bindExternalConfirmation({
    reviewInWindow: async () => assert.fail('The chat card is available'),
    approve: ({ proposal, refused }) => { cards.push(proposal); refused?.('declined'); return Promise.resolve(false); },
  })({ label: 'external message', confirmation: 'Send this exact message to the paired recipient?' });
  const ports = { approveSend, approveFileSend: approveSend, externalWritesAllowed: () => true, files: {},
    messaging: { target: () => ({ name: 'Telegram', account: 'bot', attaches: false, peer: { id: 'peer', chatId: '7' } }),
      send: async (message: unknown) => { sent.push(message); return { status: 'sent', messageId: '1' }; },
      drafts: { require: () => draft } } } as never;
  const registry = new CommandRegistry<ChatRunCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true });
  [...bindMessageTools(ports), ...bindMessageDraftTools(ports)].forEach((entry) => registry.register(entry));
  const result = await registry.invoke(id, input, { actor: 'agent', origin: 'ai-run', scope: 'other', turn: 'turn', tool } as never);
  return { cards, sent, result };
}

for (const [id, input] of [['messaging.send', { channel: 'telegram', text: 'Running late' }],
  ['messaging.draft.send', { id: 'draft-1', revision: 1 }]] as const) {
  test(id + ': the card has the danger look, since a sent message cannot be taken back', async () => {
    const { cards, sent, result } = await sendCard(id, input);
    assert.deepEqual(cards.map(({ danger, rememberKey }) => [danger, rememberKey]), [[true, undefined]]);
    assert.deepEqual(sent, []);
    assert.deepEqual(result, { status: 'declined' });
  });
}
