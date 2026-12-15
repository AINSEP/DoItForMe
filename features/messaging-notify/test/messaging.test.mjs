import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createMessaging } from '@difm/messaging-notify';
import { createSqliteMessagingStore, migrateMessaging } from '@difm/messaging-notify/adapters';

const owner = { chatId: '3', userId: '3' };
const stranger = { chatId: '4', userId: '4' };
const account = { id: '1', label: 'fixture_bot' };
const approval = { id: 'review', expiresAt: 90_000 };

function fixture({ db }) {
  let sequence = 0;
  let generation = 0;
  let challenge = 0;
  let at = 2_000;
  const decisions = [];
  const ignored = [];
  const updates = [];
  migrateMessaging({ db });
  const settings = {
    store: createSqliteMessagingStore({ db }), now: () => at, newId: () => String(++generation), newCode: () => (++challenge).toString(16).padStart(32, '0'),
    signal: new AbortController().signal, logIgnored: ({ reason }) => ignored.push(reason),
    vault: { account: () => account, open: async () => 'fixture credential' },
    approvals: { pending: () => decisions.length === 0,
      decide: (decision) => {
        if (decisions.length) return false;
        decisions.push(decision);
        return true;
      } },
    channel: { poll: async () => updates.splice(0), send: async () => ({ kind: 'delivered', messageId: '12' }) },
  };
  const receive = ({ peer = owner, text, replyTo }) => {
    updates.push({ cursor: ++sequence, message: { ...peer, text, replyTo } });
  };
  return { decisions, ignored, receive, start: () => createMessaging(settings), advance: ({ ms }) => { at += ms; } };
}

test('only a paired owner reply to the exact current prompt records a decision', async (context) => {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  context.after(() => db.close());
  const state = fixture({ db });
  const first = state.start();
  first.pair();
  state.receive({ peer: stranger, text: '/pair wrong' });
  state.receive({ text: '/pair ' + first.status().challenge.code });
  await first.poll();
  assert.equal(first.status().paired, true);
  assert.equal(first.status().challenge, null);
  const active = state.start();
  await active.send({ pairingId: active.pairing().id, text: 'Review the task', approval });
  const replyTo = { messageId: '12', userId: account.id };
  state.receive({ peer: stranger, text: 'approve', replyTo });
  state.receive({ text: 'approve' });
  state.receive({ text: 'reject', replyTo: { ...replyTo, messageId: '13' } });
  state.receive({ text: 'approve', replyTo });
  state.receive({ text: 'reject', replyTo });
  await active.poll();
  assert.deepEqual(state.decisions, [{ ...approval, decision: 'approve' }]);
  assert.deepEqual(state.ignored, ['pairing-code-required', 'unpaired-sender', 'unsupported-reply', 'review-unavailable', 'review-unavailable']);
});

test('expired pairing codes and revoked reply references fail closed', async (context) => {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  context.after(() => db.close());
  const state = fixture({ db });
  const active = state.start();
  active.pair();
  const expired = active.status().challenge.code;
  state.advance({ ms: 300_000 });
  state.receive({ text: '/pair ' + expired });
  await active.poll();
  assert.equal(active.status().paired, false);
  active.pair();
  state.receive({ text: '/pair ' + active.status().challenge.code });
  await active.poll();
  const pairingId = active.pairing().id;
  await active.send({ pairingId, text: 'Review the task', approval: { ...approval, expiresAt: 400_000 } });
  active.unpair();
  active.pair();
  state.receive({ text: '/pair ' + active.status().challenge.code });
  state.receive({ text: 'reject', replyTo: { messageId: '12', userId: account.id } });
  await active.poll();
  assert.notEqual(active.pairing().id, pairingId);
  assert.deepEqual(state.decisions, []);
  assert.deepEqual(await active.send({ pairingId, text: 'Old notification' }), { kind: 'permanent-failure' });
});
