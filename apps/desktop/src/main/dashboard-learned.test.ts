import assert from 'node:assert/strict';
import { it } from 'node:test';
import { assistantDashboardItem, dashboardSummary } from '@difm/contracts';
import type { LearningEvent } from '@difm/contracts/learning';
import { bindApprovals } from './composition/bridges/admin-dashboard.ts';

const actionItems = { enabled: () => false } as Parameters<typeof bindApprovals>[0]['actionItems'];
const event = (id: string, fields: Partial<LearningEvent>): LearningEvent => ({ id, groupId: id, kind: 'memory', action: 'added', targetKey: 'm-' + id,
  beforeText: null, afterText: 'Use api_key=sk-abcdefghijklmnopqrstuvwxyz0123456789 for reports', risk: 'risky', riskReasons: [], status: 'pending', trigger: 'ai',
  sourceRunId: null, sourceConversationId: null, sourceMessageId: null, createdAt: 1, decidedAt: null, undoOf: null, ...fields });
const events = [event('one', {}), event('two', { kind: 'skill', targetKey: 'learned:weekly-report', afterText: '---\nname: weekly-report\n---' })];

it('lists waiting learned items with a link to each, counted as the Learning page counts them', () => {
  const approvals = bindApprovals({ actionItems, pendingChat: () => [], pendingLearning: () => ({ events, pendingCount: 33 }) })(5, 'user');
  assert.equal(approvals.count, 33);
  assert.equal(approvals.learned, 33);
  assert.deepEqual(approvals.items.map(({ kind, href }) => [kind, href]),
    [['learned-memory', '#/learning?item=one'], ['learned-skill', '#/learning?item=two']]);
  const [memory, skill] = approvals.items;
  // The same redaction as every other row: secrets go.
  assert.match(memory!.title, /^Use api_key/u);
  assert.doesNotMatch(memory!.title, /sk-abcdefghij/u);
  assert.equal(skill!.title, 'weekly-report');
  assert.ok(dashboardSummary.shape.approvals.safeParse(approvals).success);
});

it('limits the rows but not the count', () => {
  const approvals = bindApprovals({ actionItems, pendingChat: () => [], pendingLearning: () => ({ events, pendingCount: 2 }) })(1, 'user');
  assert.equal(approvals.items.length, 1);
  assert.equal(approvals.count, 2);
});

it('keeps learned text out of what the assistant is shown', () => {
  const approvals = bindApprovals({ actionItems, pendingChat: () => [], pendingLearning: () => ({ events, pendingCount: 2 }) })(5, 'agent');
  assert.deepEqual(approvals.items.map(({ id, title }) => [id, title]), [['one', 'Learned item'], ['two', 'Learned skill']]);
  assert.equal(assistantDashboardItem({ id: 'a', title: 'Mine', kind: 'action-item', href: '#/action-items?item=a' }).title, 'Mine');
});

it('works without the learning feature', () => {
  const approvals = bindApprovals({ actionItems, pendingChat: () => [] })(5, 'user');
  assert.deepEqual(approvals, { count: 0, chat: 0, actionItems: 0, learned: 0, items: [] });
});
