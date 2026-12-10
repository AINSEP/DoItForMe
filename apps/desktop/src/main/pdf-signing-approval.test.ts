import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approvalAnswer } from '@difm/contracts';
import { createChatApprovalCards } from '@difm/chat/adapters';
import { SURFACE_EXCHANGE_ID_PARAM } from '@jini-ai/core';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { JSDOM } from 'jsdom';

test('fill-and-sign raw input is only in the View raw disclosure', async () => {
  const cards = createChatApprovalCards();
  let resolveOpened: (value: unknown) => void = () => {};
  const openedPromise = new Promise<unknown>((resolve) => { resolveOpened = resolve; });
  const { signal } = new AbortController();
  const turn = { owner: 'app', threadId: 'synthetic-chat', runId: 'synthetic-run', messageId: 'synthetic-reply',
    lifetime: signal, terminal: false, approvalOpened: (value: unknown) => resolveOpened(value), approvalClosed: () => {} };
  const name = 'topmostSubform[0].Page1[0].c1_01[0]';
  const result = cards.ask({ turn, record: () => {}, proposal: {
    descriptor: { id: 'pdf.fill_and_sign' }, signal,
    input: { formValues: { [name]: true } }, details: [{ label: 'Individual', value: 'Checked' }],
  } });
  const markup = parseUIResource({ value: await openedPromise })?.resource.text;
  assert.ok(markup);
  const id = new RegExp(`"${SURFACE_EXCHANGE_ID_PARAM}":"([a-f0-9-]+)"`, 'u').exec(markup)?.[1];
  assert.ok(id);
  const disclosure = markup.indexOf('View raw');
  assert.ok(disclosure > 0);
  assert.match(markup.slice(0, disclosure), /Checked/u);
  assert.doesNotMatch(markup.slice(0, disclosure), /topmostSubform/u);
  const dom = new JSDOM(markup);
  const raw = [...dom.window.document.querySelectorAll('summary')].find((item) => item.textContent === 'View raw')?.parentElement;
  assert.match(raw?.textContent ?? '', /topmostSubform/u);
  raw?.remove();
  assert.doesNotMatch(dom.window.document.body.textContent, /topmostSubform/u);
  cards.answer(approvalAnswer.parse({ conversationId: turn.threadId, answer: { [SURFACE_EXCHANGE_ID_PARAM]: id, decision: 'cancel' } }));
  assert.equal(await result, false);
});
