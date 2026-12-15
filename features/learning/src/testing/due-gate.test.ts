import assert from 'node:assert/strict';
import { test } from 'node:test';
import { periodicEvery, reviewDue, type GateLimits, type TurnFacts } from '../core/due-gate.js';

const facts = (over: Partial<TurnFacts> = {}): TurnFacts => ({ status: 'succeeded', userText: 'Thanks', successfulTurnsInChat: 1, ...over });
const limits = (over: Partial<GateLimits> = {}): GateLimits =>
  ({ paused: false, reviewsToday: 0, dailyCap: 20, selfReview: false, fastApiOnly: false, ...over });

test('a successful ordinary turn is not due', () => {
  assert.deepEqual(reviewDue({ facts: facts(), limits: limits() }), { due: false, reason: 'not-due' });
});

test('turn and setting limits block review', () => {
  assert.deepEqual(reviewDue({ facts: facts({ status: 'failed' }), limits: limits() }), { due: false, reason: 'failed' });
  assert.deepEqual(reviewDue({ facts: facts(), limits: limits({ selfReview: true }) }), { due: false, reason: 'self' });
  assert.deepEqual(reviewDue({ facts: facts(), limits: limits({ fastApiOnly: true }) }), { due: false, reason: 'fast-api' });
  assert.deepEqual(reviewDue({ facts: facts(), limits: limits({ paused: true }) }), { due: false, reason: 'paused' });
  assert.deepEqual(reviewDue({ facts: facts(), limits: limits({ reviewsToday: 20 }) }), { due: false, reason: 'cap' });
});

test('memory and correction cues trigger a review', () => {
  assert.deepEqual(reviewDue({ facts: facts({ userText: 'Remember that I use pnpm' }), limits: limits() }), { due: true, trigger: 'remember' });
  assert.deepEqual(reviewDue({ facts: facts({ userText: 'Recuerda que prefiero té' }), limits: limits() }), { due: true, trigger: 'remember' });
  assert.deepEqual(reviewDue({ facts: facts({ userText: 'Actually, that was wrong' }), limits: limits() }), { due: true, trigger: 'correction' });
});

test('every periodic turn is due', () => {
  assert.equal(periodicEvery, 8);
  assert.deepEqual(reviewDue({ facts: facts({ successfulTurnsInChat: 8 }), limits: limits() }), { due: true, trigger: 'periodic' });
  assert.deepEqual(reviewDue({ facts: facts({ successfulTurnsInChat: 16 }), limits: limits() }), { due: true, trigger: 'periodic' });
  assert.deepEqual(reviewDue({ facts: facts({ successfulTurnsInChat: 7 }), limits: limits() }), { due: false, reason: 'not-due' });
});

test('a failed turn wins over a cue', () => {
  assert.deepEqual(reviewDue({ facts: facts({ status: 'failed', userText: 'Remember this' }), limits: limits() }), { due: false, reason: 'failed' });
});
