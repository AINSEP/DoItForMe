import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewDue, type GateLimits, type TurnFacts } from '../core/due-gate.js';

const facts = (over: Partial<TurnFacts> = {}): TurnFacts => ({ status: 'succeeded', userText: 'Thanks', successfulTurnsInChat: 1, ...over });
const limits = (over: Partial<GateLimits> = {}): GateLimits =>
  ({ paused: false, reviewsToday: 0, dailyCap: 20, selfReview: false, fastApiOnly: false, ...over });

test('memory and correction cues trigger a review', () => {
  assert.deepEqual(reviewDue({ facts: facts({ userText: 'Remember that I use pnpm' }), limits: limits() }), { due: true, trigger: 'remember' });
  assert.deepEqual(reviewDue({ facts: facts({ userText: 'Recuerda que prefiero té' }), limits: limits() }), { due: true, trigger: 'remember' });
  assert.deepEqual(reviewDue({ facts: facts({ userText: 'Actually, that was wrong' }), limits: limits() }), { due: true, trigger: 'correction' });
});
