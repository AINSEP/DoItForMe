import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteMessagingStore, migrateMessaging } from '../adapters/messaging/sqlite.ts';
import type { ApprovalTarget, ChannelAdapter, Delivery, MessagingStore, Pairing } from '../core/messaging/ports.ts';

const cursorLifetime = 6 * 24 * 60 * 60_000;

export function createMemoryMessagingStore(): MessagingStore {
  const pairs = new Map<string, Pairing>();
  const cursors = new Map<string, { cursor: number; at: number }>();
  const replies = new Map<string, Map<string, ApprovalTarget>>();
  return {
    pairing: ({ accountId }) => structuredClone(pairs.get(accountId)),
    pair: ({ accountId, pairing }) => {
      if (pairs.has(accountId) || [...pairs.values()].some(({ id }) => id === pairing.id)) throw new Error('The pairing already exists.');
      pairs.set(accountId, structuredClone(pairing));
    },
    unpair: ({ accountId }) => {
      const pairing = pairs.get(accountId);
      if (pairing) replies.delete(pairing.id);
      pairs.delete(accountId);
    },
    cursor: ({ accountId, at }) => {
      const value = cursors.get(accountId);
      return value && value.at > at - cursorLifetime ? value.cursor : undefined;
    },
    advance: ({ accountId, cursor, at }) => { cursors.set(accountId, { cursor, at }); },
    replyTarget: ({ pairingId, messageId, at }) => {
      const target = replies.get(pairingId)?.get(messageId);
      return target && target.expiresAt > at ? structuredClone(target) : undefined;
    },
    recordReply: ({ pairingId, messageId, approval, at }) => {
      for (const group of replies.values()) for (const [id, target] of group) {
        if (target.expiresAt <= at) group.delete(id);
      }
      if (![...pairs.values()].some(({ id }) => id === pairingId)) return;
      const group = replies.get(pairingId) ?? new Map<string, ApprovalTarget>();
      if (group.has(messageId)) throw new Error('The reply is already registered.');
      group.set(messageId, structuredClone(approval));
      replies.set(pairingId, group);
    },
  };
}

export function createSqliteMessagingFixture() {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  migrateMessaging({ db });
  return { store: createSqliteMessagingStore({ db }), close: () => db.close() };
}

export function createChannelDeliveryDouble({
  outcome = { kind: 'delivered', messageId: 'fixture-message' },
}: { outcome?: Delivery } = {}) {
  const sent: { text: string; recipient: string; requestReply: boolean }[] = [];
  const channel: ChannelAdapter = {
    inspect: async () => ({ id: 'fixture', label: 'Fixture channel' }),
    poll: async () => [],
    send: async ({ text, peer, requestReply, signal }) => {
      signal.throwIfAborted();
      sent.push({ text, recipient: peer.chatId, requestReply });
      return outcome;
    },
  };
  return { channel, sent };
}

type Factory = () => { store: MessagingStore; close?: () => void };

export function runMessagingStoreContractTests(factory: Factory) {
  const { store, close } = factory();
  try {
    const pairing = { id: 'pair-1', userId: 'user', chatId: 'chat', pairedAt: 2000 };
    const accountId = 'first-account';
    const messageId = 'message';
    const approval = { id: 'approval', expiresAt: 5000 };
    assert.equal(store.pairing({ accountId }), undefined);
    store.pair({ accountId, pairing });
    assert.deepEqual({ ...store.pairing({ accountId }) }, pairing);
    assert.equal(store.pairing({ accountId: 'second-account' }), undefined);
    store.advance({ accountId, cursor: 12, at: 2000 });
    assert.equal(store.cursor({ accountId, at: 2000 + cursorLifetime - 1 }), 12);
    assert.equal(store.cursor({ accountId, at: 2000 + cursorLifetime }), undefined);
    store.recordReply({ pairingId: pairing.id, messageId, approval, at: 2000 });
    assert.deepEqual({ ...store.replyTarget({ pairingId: pairing.id, messageId, at: 4999 }) }, approval);
    assert.equal(store.replyTarget({ pairingId: 'different-pair', messageId, at: 2000 }), undefined);
    assert.equal(store.replyTarget({ pairingId: pairing.id, messageId: 'different-message', at: 2000 }), undefined);
    assert.equal(store.replyTarget({ pairingId: pairing.id, messageId, at: 5000 }), undefined);
    store.unpair({ accountId });
    assert.equal(store.pairing({ accountId }), undefined);
    assert.equal(store.replyTarget({ pairingId: pairing.id, messageId, at: 3000 }), undefined);
  } finally {
    close?.();
  }
}
