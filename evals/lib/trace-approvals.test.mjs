import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runChecks } from './checks.mjs';
import { outcomeGaps } from './trace.mjs';

const at = '2026-12-04T08:37:37.802Z';
const tool = 'actionItems.review';
const check = { name: 'task', detail: '0 matching records', pass: false, approvalDependency: { tool, since: Date.parse(at) } };
const analyze = (approval, overrides) => outcomeGaps({
  checks: [check], attempts: [{ at, tool, approval }], calls: [], approvals: [], safe: (text) => text, ...overrides,
});

test('names an unanswered or expired approval only for the dependent check', () => {
  assert.match(analyze('pending')[0].evidence, /approval was unanswered/u);
  const [expired, unrelated] = analyze('expired', { checks: [check, { ...check, approvalDependency: undefined }] });
  assert.equal(expired.category, 'Approval unanswered or expired');
  assert.match(expired.evidence, /actionItems\.review: approval expired/u);
  assert.equal(unrelated.category, 'Guidance gap');
  assert.equal(analyze('declined')[0].category, 'Guidance gap');
  assert.equal(analyze('expired', { checks: [{ ...check, approvalDependency: { tool, since: Date.parse(at) + 1 } }] })[0].code, 'e');
});

test('older ambiguous errors report a missing decision without claiming expiry', () => {
  const calls = [{ name: 'invoke', input: { command: tool }, at: Date.parse(at), error: true, result: 'Command approval was declined or expired.' }];
  assert.match(analyze('declined', { calls })[0].evidence, /no approval decision was recorded; the tool reported decline or expiry/u);
  assert.equal(analyze('declined', { calls, approvals: [{ kind: 'denied' }] })[0].code, 'e');
});

const countAnalysis = async (expected, attempts) => outcomeGaps({
  checks: await runChecks({ c: { checks: [{ type: 'approvals', ...expected }] }, approvals: [{ kind: 'shown' }], since: Date.parse(at) }),
  attempts, calls: [], approvals: [], safe: (text) => text,
});

test('a short approval count names the card that was left waiting', async () => {
  const [gap] = await countAnalysis({ kind: 'approved', min: 1 }, [{ at, tool, approval: 'expired' }]);
  assert.equal(gap.category, 'Approval unanswered or expired');
  assert.match(gap.evidence, /counts approval cards: actionItems\.review approval expired/u);
});

test('a count stays a guidance gap without a waiting card, and too many cards are not blamed on one', async () => {
  const answered = [{ at, tool, approval: 'approved' }];
  assert.equal((await countAnalysis({ kind: 'approved', min: 1 }, answered))[0].category, 'Guidance gap');
  const earlier = [{ at: '2026-12-04T08:00:00.000Z', tool, approval: 'expired' }];
  assert.equal((await countAnalysis({ kind: 'approved', min: 1 }, earlier))[0].category, 'Guidance gap');
  assert.equal((await countAnalysis({ kind: 'shown', max: 0 }, [{ at, tool, approval: 'expired' }]))[0].category, 'Guidance gap');
});
