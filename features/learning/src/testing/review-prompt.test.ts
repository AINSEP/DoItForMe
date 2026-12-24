import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewPrompt } from '../core/review-prompt.js';

test('the prompt carries the exchange as data', () => {
  const text = reviewPrompt({ exchange: { user: 'I use pnpm', assistant: 'Noted' } });
  assert.match(text, /Return JSON only/u);
  assert.match(text, /"user":"I use pnpm"/u);
});
