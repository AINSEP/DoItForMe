import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickReviewModel } from '../core/review-model.js';

const models = (...ids: string[]) => ids.map((id) => ({ id }));

test('picks the cheapest known model for the engine', () => {
  assert.deepEqual(pickReviewModel({ agentId: 'claude', models: models('sonnet', 'haiku'), selectedModel: 'sonnet' }),
    { model: 'haiku', reasoning: null, why: 'smallest Claude model' });
  assert.deepEqual(pickReviewModel({ agentId: 'codex', models: models('gpt-6.2-sol', 'gpt-6.1-sol'), selectedModel: 'gpt-6.2-sol' }),
    { model: 'gpt-6.2-sol', reasoning: null, why: 'no cheaper Codex model, low reasoning effort instead' });
  assert.equal(pickReviewModel({ agentId: 'codex', models: models('gpt-6.1-sol'), selectedModel: 'gpt-6.1-sol' }).model, 'gpt-6.1-sol');
  assert.deepEqual(pickReviewModel({ agentId: 'other', models: models('big', 'small-low'), selectedModel: 'big' }),
    { model: 'small-low', reasoning: null, why: 'lowest-effort variant' });
  assert.deepEqual(pickReviewModel({ agentId: 'other', models: models('big'), selectedModel: 'big' }),
    { model: 'big', reasoning: null, why: 'no cheaper model known, using the selected one' });
});

test('an override from the Learning settings wins when the model is installed', () => {
  assert.deepEqual(pickReviewModel({ agentId: 'claude', models: models('haiku', 'sonnet'), selectedModel: 'sonnet',
    overrideModel: 'sonnet', overrideReasoning: 'high' }), { model: 'sonnet', reasoning: 'high', why: 'chosen in Learning settings' });
  assert.equal(pickReviewModel({ agentId: 'claude', models: models('haiku'), selectedModel: 'haiku', overrideModel: 'missing' }).model, 'haiku');
  assert.equal(pickReviewModel({ agentId: 'codex', models: models('x'), selectedModel: 'x', reasoningOptions: ['low', 'high'] }).reasoning, 'low');
});
