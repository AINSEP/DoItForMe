import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askChoiceToolId, choiceAnswer, type ChoiceAnswer } from '@difm/contracts';
import { typedAnswerDelivery } from '../react/ChatSurfaces.js';

test('typed words go to the waiting question card, and fall back to a normal message when none waits', async () => {
  const sent: ChoiceAnswer[] = [];
  let delivered = true;
  const deliver = typedAnswerDelivery({ conversationId: 'chat-1', record: async (input) => {
    sent.push(choiceAnswer.parse(input));
    return { delivered };
  } });
  assert.equal(deliver?.toolName, askChoiceToolId);
  assert.equal(await deliver?.({ text: 'Make it Sunday' }), 'delivered');
  assert.deepEqual(sent, [{ conversationId: 'chat-1', answer: { __typedAnswer: 'Make it Sunday' } }]);
  delivered = false;
  assert.equal(await deliver?.({ text: 'Make it Sunday' }), 'not-pending');
});

test('a refused delivery keeps the draft, and there is no route without a chat', async () => {
  const deliver = typedAnswerDelivery({ conversationId: 'chat-1', record: async () => { throw new Error('refused'); } });
  assert.equal(await deliver?.({ text: 'Make it Sunday' }), 'failed');
  assert.equal(typedAnswerDelivery({ record: async () => ({ delivered: true }) }), undefined);
});

test('one answer cannot be both a card click and typed words', () => {
  const answer = { __exchangeId: '8d6f0f57-6f0a-4c2e-9c55-0d5f4a6f9b10', __typedAnswer: 'yes' };
  assert.equal(choiceAnswer.safeParse({ conversationId: 'chat-1', answer }).success, false);
  assert.equal(choiceAnswer.safeParse({ conversationId: 'chat-1', answer: { __typedAnswer: '   ' } }).success, false);
});
