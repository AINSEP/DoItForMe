import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SURFACE_DISMISSED_PARAM, SURFACE_EXCHANGE_ID_PARAM, SURFACE_TYPED_ANSWER_PARAM } from '@jini-ai/core';
import { approvalAnswer } from '@difm/contracts';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { createChatApprovalCards } from './chat-approval-cards.js';

function setup() {
  const cards = createChatApprovalCards();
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

test('fill-and-sign raw input is only in the View raw disclosure', async () => {
  const s = setup();
  const name = 'topmostSubform[0].Page1[0].c1_01[0]';
  const result = s.cards.ask({ turn: s.turn, record: s.record, proposal: {
    descriptor: { id: 'pdf.fill_and_sign' }, signal: s.signal,
    input: { formValues: { [name]: true } }, details: [{ label: 'Individual', value: 'Checked' }],
  } });
  const { id, markup } = await s.exchangeFromCard();
  const disclosure = markup.indexOf('View raw');
  assert.ok(disclosure > 0);
  assert.match(markup.slice(0, disclosure), /Checked/u);
  assert.doesNotMatch(markup.slice(0, disclosure), /topmostSubform/u);
  const { JSDOM } = await import('jsdom');
  const dom = new JSDOM(markup);
  const raw = [...dom.window.document.querySelectorAll('summary')].find((item) => item.textContent === 'View raw')?.parentElement;
  assert.match(raw?.textContent ?? '', /topmostSubform/u);
  raw?.remove();
  assert.doesNotMatch(dom.window.document.body.textContent, /topmostSubform/u);
  s.answer(id, { decision: 'cancel' });
  assert.equal(await result, false);
});
