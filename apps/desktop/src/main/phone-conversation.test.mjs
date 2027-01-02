import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createInMemoryEventLog } from '@jini-ai/daemon';
import { bindPhoneChat, createPhoneRunStore, phoneResultLink } from '@difm/chat/adapters';

function phone(t, { offline = false, prepare, start } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const store = createPhoneRunStore({ db, changed() {} });
  prepare?.(store);
  const sent = [];
  const prompts = [];
  const reports = [];
  const route = {
    channel: 'fixture', pairing: { id: 'pair' }, signal: new AbortController().signal,
    current: () => true,
    async send({ text }) {
      if (offline) throw new Error('offline');
      sent.push(text);
      return { kind: 'delivered' };
    },
    async attach() { throw new Error('unexpected attachment'); },
  };
  const lifecycle = {
    async stream({ onEvent }) {
      onEvent({ kind: 'agent', payload: { type: 'text_delta', delta: 'Blue sky' } });
      onEvent({ kind: 'end', payload: { code: 0, status: 'succeeded' } });
      return { kind: 'ok', unsubscribe() {} };
    },
    async waitForTerminal() {},
    async cancel() {},
  };
  const host = {
    lifecycle,
    async startTurn({ prompt }, { scope }) {
      prompts.push(prompt);
      await start?.(scope);
      return { runId: 'host-' + prompts.length };
    },
  };
  const chat = bindPhoneChat({
    store, selection: { read: () => null }, history: Promise.resolve(createInMemoryEventLog({})),
    chat: async () => ({ isAgentInstalled: () => true, host }),
    artifacts: { load: async () => undefined }, supportsRestrictedChat: () => true,
    link: phoneResultLink({}), report: ({ operation }) => reports.push(operation),
  });
  t.after(() => chat.stop());
  const send = (text) => chat.receive({ text, route });
  const turn = async (text) => { await send(text); await chat.drain(); };
  return { chat, store, sent, prompts, reports, route, send, turn };
}

test('phone replies use earlier completed turns until the person starts a new conversation', async (t) => {
  const { turn, prompts, sent, store } = phone(t);
  await turn('Describe the view');
  assert.equal(store.latest('pair').status, 'completed');
  assert.match(sent.at(-1), /Blue sky/u);
  await turn('Which colour?');
  assert.match(prompts[1], /Describe the view.*Blue sky.*Which colour/su);
  await turn('/new');
  await turn('Start again');
  assert.equal(prompts[2], 'Start again');
  assert.equal(store.list().runs.length, 3);
});

test('a disconnected phone keeps the saved answer and a delivery warning', async (t) => {
  const { turn, reports, store } = phone(t, { offline: true });
  await turn('Describe the view');
  const detail = store.detail(store.latest('pair').id);
  assert.equal(detail.result, 'Blue sky');
  assert.ok(detail.activity.some(({ detail: text }) => text.includes('could not be confirmed')));
  assert.ok(reports.includes('phone.send'));
});

test('two simultaneous requests from one pairing start one turn and stopping it permits a retry', async (t) => {
  const ready = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const { turn, send, prompts, store, sent, chat } = phone(t, { start: async (scope) => {
    ready.resolve(scope.phone);
    await resume.promise;
  } });
  await Promise.all([send('first'), send('second')]);
  const scope = await ready.promise;
  await send('/new');
  await send('/stop');
  assert.equal(scope.signal.aborted, true);
  resume.resolve();
  await chat.drain();
  assert.equal(store.latest('pair').status, 'stopped');
  assert.ok(sent.some((text) => text.includes('still finishing')));
  assert.ok(sent.some((text) => text.includes('before starting')));
  await turn('retry');
  assert.deepEqual(prompts, ['first', 'retry']);
  assert.equal(store.latest('pair').status, 'completed');
});

test('restart interrupts unfinished phone work and cancels its outstanding review', async (t) => {
  const { turn, store, sent } = phone(t, { prepare(s) {
    s.create({ id: 'old', channel: 'fixture', pairingId: 'pair', thread: 'old', prompt: 'draft', at: 1, title: 'draft' });
    s.addReview({ id: 'review', runId: 'old', pairingId: 'pair', server: 'fixture', tool: 'save', args: '{}', expiresAt: Date.now() + 60_000 });
  } });
  await turn('/status');
  assert.match(sent.at(-1), /interrupted/u);
  assert.equal(store.detail('old').reviews[0].state, 'cancelled');
  await turn('/approve review');
  assert.match(sent.at(-1), /no longer available/u);
});

test('empty input, an expired pairing and shutdown cannot launch a phone request', async (t) => {
  const { turn, chat, route, sent, store } = phone(t);
  await turn('  ');
  await turn('/status');
  assert.match(sent[0], /No phone runs/u);
  route.current = () => false;
  await turn('expired');
  route.current = () => true;
  chat.stop();
  await turn('late');
  assert.deepEqual(store.list().runs, []);
  assert.equal(sent.length, 1);
});
