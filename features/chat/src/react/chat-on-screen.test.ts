import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mayMovePage, showChat } from './chat-on-screen.ts';

test('only the chat the owner had on screen last may move the page', () => {
  assert.equal(mayMovePage('first'), true);
  showChat('first');
  assert.equal(mayMovePage('first'), true);
  assert.equal(mayMovePage('second'), false);
  showChat('second');
  assert.equal(mayMovePage('first'), false);
});
