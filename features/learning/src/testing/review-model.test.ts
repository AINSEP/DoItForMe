import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickReviewModel } from '../core/review-model.js';

const models = (...ids: string[]) => ids.map((id) => ({ id }));

test('picks the cheapest known model for the engine', () => {
  assert.deepEqual(pickReviewModel({ agentId: 'claude', models: [{ id: 'sonnet', cost: { input: 3, output: 5 } }, { id: 'haiku', cost: { input: 1, output: 2 } }], selectedModel: 'sonnet' }),
    { model: 'haiku', reasoning: null, why: 'lower published token prices' });
  assert.deepEqual(pickReviewModel({ agentId: 'codex', models: models('gpt-6.2-sol', 'gpt-6.1-sol'), selectedModel: 'gpt-6.2-sol' }),
    { model: 'gpt-6.2-sol', reasoning: null, why: 'no cheaper model known, using the selected one' });
  assert.equal(pickReviewModel({ agentId: 'codex', models: models('gpt-6.1-sol'), selectedModel: 'gpt-6.1-sol' }).model, 'gpt-6.1-sol');
  assert.deepEqual(pickReviewModel({ agentId: 'other', models: [{ id: 'big', cost: { input: 2, output: 3 } }, { id: 'small-low', cost: { input: 1, output: 2 } }], selectedModel: 'big' }),
    { model: 'small-low', reasoning: null, why: 'lower published token prices' });
  assert.deepEqual(pickReviewModel({ agentId: 'other', models: models('big'), selectedModel: 'big' }),
    { model: 'big', reasoning: null, why: 'no cheaper model known, using the selected one' });
});

test('only listed models with lower prices qualify and missing prices preserve the choice', async () => {
  const { pricedModels } = await import('../adapters/review-input.js');
  const listed = models('first-low', 'chosen');
  const load = async () => ({ openai: { models: {
    'first-low': { cost: { input: 6, output: 7 } }, chosen: { cost: { input: 8, output: 7 } },
    unavailable: { cost: { input: 1, output: 1 } },
  } } });
  const pick = (rows: typeof listed) => pickReviewModel({ agentId: 'codex', models: rows, selectedModel: 'chosen', reasoningOptions: ['low'] });
  assert.equal(pick(await pricedModels('codex', listed, load)).model, 'first-low');
  const offline = await pricedModels('codex', listed, async () => { throw new Error('offline'); });
  assert.deepEqual(pick(offline), { model: 'chosen', reasoning: 'low', why: 'no cheaper model known, using the selected one' });
});

test('model-specific effort levels take precedence over the engine defaults', () => {
  const request = { agentId: 'other', selectedModel: 'saved', reasoningOptions: ['low'] };
  assert.equal(pickReviewModel({ ...request, models: [{ id: 'saved', reasoning: [] }] }).reasoning, null);
  assert.equal(pickReviewModel({ ...request, reasoningOptions: [], models: [{ id: 'saved', reasoning: [{ id: 'low' }] }] }).reasoning, 'low');
});
