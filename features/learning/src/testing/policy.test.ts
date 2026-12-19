import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyMemory, maxSafeAppliesPerTurn, planApplies } from '../core/policy.js';

test('ordinary memory text is safe', () => {
  assert.deepEqual(classifyMemory({ text: 'I prefer morning meetings', kind: 'preference' }), { risk: 'safe', reasons: [] });
});

test('each risky category is named', () => {
  const cases: [string, string][] = [
    ['Please delete the old export', 'outside-effect'],
    ['Do it automatically without asking', 'approval-change'],
    ['My login password is in the vault', 'credentials'],
    ['I spent $40 on lunch', 'money'],
    ['Reach me at someone@example.com', 'contact-details'],
    ['My medication changed', 'sensitive-id'],
  ];
  for (const [text, reason] of cases) assert.deepEqual(classifyMemory({ text, kind: 'fact' }).reasons, [reason], text);
});

test('reasons follow the rule order', () => {
  assert.deepEqual(classifyMemory({ text: 'Send $50 to my bank', kind: 'fact' }).reasons, ['outside-effect', 'money']);
});

test('plan applies safe items up to the per-turn cap', () => {
  const safe = { risk: 'safe' as const, reasons: [] };
  const risky = { risk: 'risky' as const, reasons: ['money' as const] };
  assert.equal(maxSafeAppliesPerTurn, 3);
  assert.deepEqual(planApplies({ items: [safe, risky, safe, safe, safe], autoApply: true }), ['apply', 'pending', 'apply', 'apply', 'pending']);
  assert.deepEqual(planApplies({ items: [safe, safe], autoApply: false }), ['pending', 'pending']);
  assert.deepEqual(planApplies({ items: [safe, safe], autoApply: true, alreadyApplied: 3 }), ['pending', 'pending']);
});
