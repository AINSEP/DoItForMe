import assert from 'node:assert/strict';
import test from 'node:test';
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { deliver, inspect, receive } from './email.mjs';

const server = { host: 'mail.example.test', user: 'synthetic', password: 'fixture-only' };
const address = 'sender@example.test';
const credential = JSON.stringify({ address, authservId: server.host, imap: server, smtp: { ...server, security: 'starttls' } });
const peer = { chatId: 'reader@example.test', userId: 'reader@example.test' };
const request = { credential, peer, text: 'Draft ready' };
const signal = new AbortController().signal;

function transport(t, sendMail) {
  const close = t.mock.fn();
  const send = t.mock.fn(sendMail);
  const create = t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: send, close, verify: async () => true }));
  return { close, send, create };
}

test('a reply preserves the thread and reports acceptance only for the matching message', async (t) => {
  const { send, close, create } = transport(t, async ({ messageId }) => ({ accepted: [peer.chatId], messageId }));
  const id = '<draft@example.test>';
  const context = JSON.stringify({ id, subject: 'Plans', references: [id] });
  const result = await deliver({ ...request, context }, signal);
  const [mail] = send.mock.calls[0].arguments;
  assert.deepEqual(result, { kind: 'delivered', confirmation: 'accepted', messageId: mail.messageId });
  assert.equal(mail.inReplyTo, id);
  assert.deepEqual(mail.references, [id]);
  assert.deepEqual(mail.envelope, { from: address, to: [peer.chatId] });
  assert.equal(mail.subject, 'Re: Plans');
  assert.equal(create.mock.calls[0].arguments[0].requireTLS, true);
  assert.equal(close.mock.callCount(), 1);
});

test('inconsistent delivery receipts leave the outcome uncertain', async (t) => {
  transport(t, async () => ({ accepted: [peer.chatId], messageId: 'other' }));
  assert.deepEqual(await deliver(request, signal), { kind: 'uncertain' });
});

for (const [reason, error, kind] of [
  ['temporary rejection', { responseCode: 451 }, 'confirmed-no-effect'],
  ['recipient refusal', { responseCode: 550 }, 'permanent-failure'],
  ['authentication failure', { code: 'EAUTH' }, 'permanent-failure'],
  ['lost connection', { code: 'ECONNRESET' }, 'uncertain'],
]) {
  test('SMTP ' + reason + ' returns ' + kind + ' and closes the transport', async (t) => {
    const { close } = transport(t, async () => { throw Object.assign(new Error('fixture'), error); });
    assert.deepEqual(await deliver(request, signal), { kind });
    assert.equal(close.mock.callCount(), 1);
  });
}

test('invalid account, thread, recipient and empty or oversized messages stop before SMTP', async (t) => {
  const { create } = transport(t, async () => assert.fail('unexpected delivery'));
  for (const change of [{ credential: '{' }, { context: 'null' }, { text: '  ' }, { text: 'x'.repeat(1801) },
    { peer: { ...peer, userId: address } }, { peer: { userId: address, chatId: address } }]) {
    assert.deepEqual(await deliver({ ...request, ...change }, signal), { kind: 'permanent-failure' });
  }
  assert.equal(create.mock.callCount(), 0);
});

test('checking an account and reading an empty inbox release both read-only mailbox locks', async (t) => {
  const { close } = transport(t, async () => assert.fail('unexpected delivery'));
  const release = t.mock.fn();
  t.mock.method(ImapFlow.prototype, 'connect', async function connect() {
    this.mailbox = { uidNext: 1, uidValidity: 2n };
  });
  const lock = t.mock.method(ImapFlow.prototype, 'getMailboxLock', async () => ({ release }));
  const disconnect = t.mock.method(ImapFlow.prototype, 'close', () => {});
  assert.deepEqual(await inspect({ credential }, signal), { id: address, label: address });
  assert.deepEqual(await receive({ credential }, signal), { updates: [], problem: false });
  assert.deepEqual(lock.mock.calls.map((call) => call.arguments), [
    ['INBOX', { readOnly: true }], ['INBOX', { readOnly: true }],
  ]);
  assert.equal(release.mock.callCount(), 2);
  assert.equal(disconnect.mock.callCount(), 2);
  assert.equal(close.mock.callCount(), 1);
});
