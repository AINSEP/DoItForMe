import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatMayMovePage } from '@difm/contracts';
import { mayMovePage, showChat } from '../react/chat-on-screen.ts';

test('only the chat the owner had on screen last may move the page', () => {
  assert.equal(mayMovePage('first'), true);
  showChat('first');
  assert.equal(mayMovePage('first'), true);
  assert.equal(mayMovePage('second'), false);
  showChat('second');
  assert.equal(mayMovePage('first'), false);
});

test('a chat whose window never answers may not move the page', async () => {
  const unanswered = async () => { throw new Error('The current page is unavailable. Keep the chat open and retry.'); };
  assert.equal(await chatMayMovePage({ pageControl: unanswered }), false);
  assert.equal(await chatMayMovePage({ pageControl: async () => ({ result: null }) }), true);
  assert.equal(await chatMayMovePage({ scheduled: true }), false);
});

test('stopping the reply reports the stop, not an off-screen chat', async () => {
  const stopped = new AbortController();
  stopped.abort();
  await assert.rejects(chatMayMovePage({ pageControl: async () => { throw new Error('gone'); } }, stopped.signal), { name: 'AbortError' });
});
