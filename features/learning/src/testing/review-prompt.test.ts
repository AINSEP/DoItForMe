import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReviewReply, reviewPrompt } from '../core/review-prompt.js';

test('the prompt carries the exchange as data', () => {
  const text = reviewPrompt({ exchange: { user: 'I use pnpm', assistant: 'Noted' } });
  assert.match(text, /Return JSON only/u);
  assert.match(text, /"user":"I use pnpm"/u);
});

test('a reply is parsed from surrounding prose and capped at three', () => {
  const memories = Array.from({ length: 5 }, (_, i) => ({ text: `Fact ${i}`, kind: 'fact' }));
  assert.deepEqual(parseReviewReply({ content: `Here you go: ${JSON.stringify({ memories })} done` }), memories.slice(0, 3));
  assert.deepEqual(parseReviewReply({ content: '{"memories":[{"text":"Likes tea","kind":"preference"}]}' }),
    [{ text: 'Likes tea', kind: 'preference' }]);
});

test('malformed or invalid replies yield nothing', () => {
  assert.deepEqual(parseReviewReply({ content: 'no json here' }), []);
  assert.deepEqual(parseReviewReply({ content: '{"memories":' }), []);
  assert.deepEqual(parseReviewReply({ content: '{"memories":[{"text":"","kind":"fact"}]}' }), []);
  assert.deepEqual(parseReviewReply({ content: '{"memories":[{"text":"Fine","kind":"unknown"}]}' }), []);
});
