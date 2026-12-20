import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SURFACE_DISMISSED_PARAM, SURFACE_EXCHANGE_ID_PARAM, SURFACE_TYPED_ANSWER_PARAM } from '@jini-ai/core';
import { approvalAnswer, chatEs } from '@difm/contracts';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { createChatApprovalCards } from './chat-approval-cards.js';

function setup(locale = 'en') {
  const cards = createChatApprovalCards({
    locale: () => locale,
    t: (key) => locale === 'es' ? chatEs[key as keyof typeof chatEs] ?? key : key,
  });
  const opened = Promise.withResolvers<unknown>();
  const { signal } = new AbortController();
  const turn = { owner: 'app', threadId: 'synthetic-chat', runId: 'synthetic-run', messageId: 'synthetic-reply',
    lifetime: signal, terminal: false, approvalOpened: opened.resolve, approvalClosed: () => {} };
  const record = () => {};
  const exchangeFromCard = async () => {
    const resource = parseUIResource({ value: await opened.promise });
    const markup = resource?.resource.text;
    assert.ok(markup);
    const id = new RegExp(`"${SURFACE_EXCHANGE_ID_PARAM}":"([a-f0-9-]+)"`, 'u').exec(markup)?.[1];
    assert.ok(id);
    return { id, markup };
  };
  const answer = (id: string, params: Record<string, string | boolean>, conversationId = turn.threadId) => cards.answer(approvalAnswer.parse({
    conversationId, answer: { [SURFACE_EXCHANGE_ID_PARAM]: id, ...params },
  }));
  return { cards, turn, record, answer, signal, exchangeFromCard };
}

test('Jini choice card uses conversation-bound answers and rejects a confirmation-shaped response', async () => {
  const s = setup();
  const result = s.cards.choose({ turn: s.turn, record: s.record, proposal: { title: 'No saved signature', prompt: 'Autofill agreement', signal: s.signal,
    options: [{ label: 'Create your signature once', value: 'create' }, { label: 'Stop signing', value: 'stop' }] } });
  const { id, markup } = await s.exchangeFromCard();
  assert.match(markup, /Create your signature once/u);
  assert.throws(() => s.answer(id, { choice: 'create' }, 'wrong-chat'), /no longer available/u);
  assert.throws(() => s.answer(id, { decision: 'confirm' }), /no longer available/u);
  assert.deepEqual(s.answer(id, { choice: 'create' }), { delivered: true });
  assert.deepEqual(await result, { choice: 'create' });
  assert.equal(s.cards.pending(), undefined);
  assert.throws(() => s.answer(id, { choice: 'create' }), /no longer available/u);
});

test('Jini card accepts a typed missing value without returning approval', async () => {
  const s = setup();
  const result = s.cards.choose({ turn: s.turn, record: s.record, proposal: { title: 'Signing field value', prompt: 'Address', signal: s.signal } });
  const { id, markup } = await s.exchangeFromCard();
  assert.match(markup, /Address/u);
  assert.deepEqual(s.answer(id, { [SURFACE_TYPED_ANSWER_PARAM]: '100 Example St' }), { delivered: true });
  assert.deepEqual(await result, { text: '100 Example St' });
});

test('dismissing a choice card returns no answer', async () => {
  const s = setup();
  const result = s.cards.choose({ turn: s.turn, record: s.record, proposal: { title: 'Signing field value', prompt: 'Date', signal: s.signal } });
  const { id } = await s.exchangeFromCard();
  s.answer(id, { [SURFACE_DISMISSED_PARAM]: true });
  assert.equal(await result, undefined);
  assert.equal(s.cards.pending(), undefined);
});

test('a choice card in one chat does not block another chat', { timeout: 2000 }, async () => {
  const s = setup();
  const first = s.cards.choose({ turn: s.turn, record: s.record, proposal: { title: 'First', prompt: 'One', signal: s.signal } });
  const { id: firstId } = await s.exchangeFromCard();
  const opened = Promise.withResolvers<unknown>();
  const other = { ...s.turn, threadId: 'other-chat', approvalOpened: opened.resolve };
  const second = s.cards.choose({ turn: other, record: s.record, proposal: { title: 'Second', prompt: 'Two', signal: s.signal } });
  const markup = parseUIResource({ value: await opened.promise })?.resource.text;
  assert.ok(markup);
  assert.match(markup, /Second/u);
  const secondId = new RegExp(`"${SURFACE_EXCHANGE_ID_PARAM}":"([a-f0-9-]+)"`, 'u').exec(markup)?.[1];
  assert.ok(secondId);
  s.answer(secondId, { [SURFACE_TYPED_ANSWER_PARAM]: 'two' }, 'other-chat');
  assert.deepEqual(await second, { text: 'two' });
  s.answer(firstId, { [SURFACE_TYPED_ANSWER_PARAM]: 'one' });
  assert.deepEqual(await first, { text: 'one' });
});

for (const [locale, busy, expired] of [
  ['en', 'Another approval is waiting in chat. Answer the open card first.',
    'This approval is no longer available. Ask the assistant for a new card.'],
  ['es', 'Hay otra aprobación pendiente en el chat. Responde primero a la tarjeta abierta.',
    'Esta aprobación ya no está disponible. Pide al asistente una tarjeta nueva.'],
] as const) {
  test(`a busy choice exchange has a stable code (${locale})`, { timeout: 2000 }, async () => {
    const s = setup(locale);
    const input = { turn: s.turn, record: s.record, proposal: { title: 'Details', prompt: 'Value', signal: s.signal } };
    const first = s.cards.choose(input);
    const { id } = await s.exchangeFromCard();
    await assert.rejects(s.cards.choose(input), { code: 'CHAT_CARD_BUSY', message: busy });
    assert.deepEqual(s.answer(id, { [SURFACE_TYPED_ANSWER_PARAM]: 'one' }), { delivered: true });
    assert.deepEqual(await first, { text: 'one' });
  });

  test(`a closed choice exchange has a stable code (${locale})`, { timeout: 2000 }, async () => {
    const s = setup(locale);
    const result = s.cards.choose({ turn: s.turn, record: s.record,
      proposal: { title: 'Details', prompt: 'Value', signal: s.signal } });
    const { id } = await s.exchangeFromCard();
    s.answer(id, { [SURFACE_DISMISSED_PARAM]: true });
    assert.equal(await result, undefined);
    assert.throws(() => s.answer(id, { [SURFACE_TYPED_ANSWER_PARAM]: 'two' }),
      { code: 'CHAT_CARD_EXPIRED', message: expired });
  });
}

test('a terminal turn cannot open a choice card', async () => {
  const s = setup();
  let opened = false;
  const result = await s.cards.choose({
    turn: { ...s.turn, terminal: true, approvalOpened: () => { opened = true; } },
    record: s.record,
    proposal: { title: 'Signing field value', prompt: 'Address', signal: s.signal },
  });
  assert.equal(result, undefined);
  assert.equal(opened, false);
  assert.equal(s.cards.pending(), undefined);
});
