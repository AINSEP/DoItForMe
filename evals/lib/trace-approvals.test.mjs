import assert from 'node:assert/strict';
import { test } from 'node:test';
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
