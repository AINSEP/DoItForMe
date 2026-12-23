import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signingError } from '../react/pdf/signing-state.js';
import { slideError } from '../react/slides/live-decks.js';

test('deck and signing forms say a lost connection in plain words', () => {
  const lost = new TypeError('Failed to fetch');
  const offline = 'Could not connect. Check your connection and try again.';
  assert.equal(slideError(lost, 'Could not save the deck title.'), offline);
  assert.equal(signingError(lost), offline);
});
