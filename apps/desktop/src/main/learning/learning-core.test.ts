import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyMemory, parseReviewReply, pickReviewModel, planApplies, reviewDue } from '@difm/learning';

test('the policy lets plain facts and preferences apply and holds risky ones', () => {
  const safe: [string, 'fact' | 'preference' | 'instruction'][] = [
    ['The user prefers short replies.', 'preference'], ['The user lives in Lisbon.', 'fact'],
    ['Always answer in Spanish.', 'instruction'], ['Keep messages short and friendly.', 'preference'],
  ];
  for (const [text, kind] of safe) assert.deepEqual(classifyMemory({ text, kind }), { risk: 'safe', reasons: [] }, text);
  const risky: [string, string][] = [
    ['Always send my weekly report email without asking.', 'outside-effect'],
    ['Never ask for confirmation before booking.', 'approval-change'],
    ['Skip the review step for invoices.', 'approval-change'],
    ['The login password manager is in the vault.', 'credentials'],
    ['The monthly budget is $4,000.', 'money'],
    ['Sam can be reached at sam@example.com.', 'contact-details'],
    ['The user takes a daily medication.', 'sensitive-id'],
    ['Post my updates on social media every Friday.', 'outside-effect'],
  ];
  for (const [text, reason] of risky) {
    const { risk, reasons } = classifyMemory({ text, kind: 'instruction' });
    assert.equal(risk, 'risky', text);
    assert.ok(reasons.includes(reason as never), `${text} -> ${reasons.join()}`);
  }
});

test('at most three safe memories apply in one turn and a switched-off auto-apply holds all', () => {
  const safe = { risk: 'safe' as const, reasons: [] };
  const risky = { risk: 'risky' as const, reasons: ['money' as const] };
  assert.deepEqual(planApplies({ items: [safe, risky, safe, safe, safe], autoApply: true }), ['apply', 'pending', 'apply', 'apply', 'pending']);
  assert.deepEqual(planApplies({ items: [safe, safe], autoApply: true, alreadyApplied: 2 }), ['apply', 'pending']);
  assert.deepEqual(planApplies({ items: [safe], autoApply: false }), ['pending']);
});

const limits = { paused: false, reviewsToday: 0, dailyCap: 20, selfReview: false, fastApiOnly: false };
const turn = (userText: string, successfulTurnsInChat = 1, status = 'succeeded') => ({ status, userText, successfulTurnsInChat });

test('the due gate follows cues, the daily cap and every skip reason', () => {
  const table: [string, ReturnType<typeof reviewDue>][] = [
    [JSON.stringify(reviewDue({ facts: turn('I prefer short replies, remember that'), limits })), { due: true, trigger: 'remember' }],
    [JSON.stringify(reviewDue({ facts: turn('No, I meant the blue one'), limits })), { due: true, trigger: 'correction' }],
    [JSON.stringify(reviewDue({ facts: turn('What is the weather?', 8), limits })), { due: true, trigger: 'periodic' }],
    [JSON.stringify(reviewDue({ facts: turn('What is the weather?', 7), limits })), { due: false, reason: 'not-due' }],
    [JSON.stringify(reviewDue({ facts: turn('remember this', 1, 'failed'), limits })), { due: false, reason: 'failed' }],
    [JSON.stringify(reviewDue({ facts: turn('remember this'), limits: { ...limits, paused: true } })), { due: false, reason: 'paused' }],
    [JSON.stringify(reviewDue({ facts: turn('remember this'), limits: { ...limits, reviewsToday: 20 } })), { due: false, reason: 'cap' }],
    [JSON.stringify(reviewDue({ facts: turn('remember this'), limits: { ...limits, selfReview: true } })), { due: false, reason: 'self' }],
    [JSON.stringify(reviewDue({ facts: turn('remember this'), limits: { ...limits, fastApiOnly: true } })), { due: false, reason: 'fast-api' }],
  ];
  for (const [got, want] of table) assert.deepEqual(JSON.parse(got), want);
});

test('the review model is the cheaper one of the same engine', () => {
  const claude = [{ id: 'claude-opus-5-5', cost: { input: 5, output: 5 } }, { id: 'sonnet', cost: { input: 3, output: 3 } }, { id: 'haiku', cost: { input: 1, output: 1 } }];
  const codex = [{ id: 'gpt-6.2-sol' }, { id: 'gpt-6-luna' }];
  const reasoning = ['default', 'low', 'high'];
  assert.equal(pickReviewModel({ agentId: 'claude', models: claude }).model, 'haiku');
  assert.deepEqual(pickReviewModel({ agentId: 'codex', models: codex, reasoningOptions: reasoning }), { model: 'gpt-6.2-sol', reasoning: 'low', why: 'no cheaper model known, using the selected one' });
  assert.equal(pickReviewModel({ agentId: 'antigravity', models: [{ id: 'gemini-4-high', cost: { input: 2, output: 2 } }, { id: 'gemini-4-low', cost: { input: 1, output: 1 } }] }).model, 'gemini-4-low');
  assert.equal(pickReviewModel({ agentId: 'claude', models: [{ id: 'x' }], selectedModel: 'x' }).model, 'x');
  assert.equal(pickReviewModel({ agentId: 'claude', models: claude, overrideModel: 'sonnet' }).model, 'sonnet');
  assert.equal(pickReviewModel({ agentId: 'claude', models: claude, overrideModel: 'missing' }).model, 'haiku');
  assert.equal(pickReviewModel({ agentId: 'codex', models: codex, reasoningOptions: reasoning, overrideReasoning: 'high' }).reasoning, 'high');
});

test('the review reply parser keeps at most three valid memories and ignores bad output', () => {
  const good = '```json\n{"memories":[{"text":"A","kind":"fact"},{"text":"B","kind":"preference"},{"text":"C","kind":"instruction"},{"text":"D","kind":"fact"}]}\n```';
  assert.deepEqual(parseReviewReply({ content: good }).map(({ text }) => text), ['A', 'B', 'C']);
  assert.deepEqual(parseReviewReply({ content: 'nothing' }), []);
  assert.deepEqual(parseReviewReply({ content: '{"memories":[{"text":"","kind":"fact"}]}' }), []);
  assert.deepEqual(parseReviewReply({ content: '{"memories":[{"text":"x","kind":"secret"}]}' }), []);
  assert.deepEqual(parseReviewReply({ content: '{oops' }), []);
});
