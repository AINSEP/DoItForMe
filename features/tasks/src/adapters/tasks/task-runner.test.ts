import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { taskTypeDefinition } from '@difm/contracts';
import { createTaskService } from './service.ts';

function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let now = Date.parse('2026-12-19T12:00:00Z');
  const tasks = createTaskService({
    db, liveTask: '1', changed: () => {},
    pluginState: () => ({ enabled: true, taskTypeIds: ['weekly-summary'] }),
  }, { now: () => new Date(now).toISOString() });
  tasks.types.register({ pluginId: 'fixture', definitions: [taskTypeDefinition.parse({
    id: 'weekly-summary', name: 'Weekly summary', plural: 'Weekly summaries', fields: [],
    artifacts: ['Summary'],
    steps: [
      { key: 'draft', label: 'Draft summary', draftKinds: ['Summary'] },
      { key: 'review', label: 'Review summary', humanOnly: true, requiredBeforeReady: true },
      { key: 'send', label: 'Send summary', humanOnly: true },
    ],
  })] });
  const { id } = tasks.create({ actor: 'user', input: { typeId: 'weekly-summary', title: 'Write the Cedar weekly summary' } });
  const { attemptId } = tasks.runner.start({ id, engine: 'fixture' });
  const step = tasks.runner.active({ id, attemptId });
  assert.ok(step);
  return {
    tasks, id, attemptId, fence: { id, attemptId, key: step.key, version: step.attempt },
    advance: (ms: number) => { now += ms; },
  };
}

test('an expired review must be refreshed before the edited draft can be approved', (t) => {
  const { tasks, id, fence, advance } = fixture(t);
  const draft = tasks.runner.draft({ ...fence, kind: 'Summary', content: 'Cedar meets Monday.' });
  assert.equal(tasks.runner.complete({ ...fence, outcome: 'done', notes: '' }).state, 'waiting');
  const before = tasks.runner.view({ id }).review;
  assert.ok(before);
  advance(24 * 60 * 60_000);

  const decision = { id, approvalId: before.approvalId, decision: 'edit' as const, requireCurrent: true,
    edits: [{ id: draft.id, content: 'Cedar meets Tuesday.' }] };
  assert.throws(() => tasks.runner.decide(decision), /no longer current/u);
  assert.throws(() => tasks.runner.start({ id, engine: 'fixture' }), /review this task/iu);
  assert.equal(tasks.detail({ id }).artifacts[0]?.content, 'Cedar meets Monday.');

  tasks.runner.refresh({ id, approvalId: before.approvalId });
  const fresh = tasks.runner.view({ id }).review;
  assert.ok(fresh);
  assert.notEqual(fresh.approvalId, before.approvalId);
  assert.throws(() => tasks.runner.decide(decision), /review has changed/u);
  tasks.runner.decide({ ...decision, approvalId: fresh.approvalId });
  assert.equal(tasks.runner.start({ id, engine: 'fixture' }).state, 'ready');
  const detail = tasks.detail({ id });
  assert.equal(detail.task.status, 'ready-to-submit');
  assert.deepEqual(detail.artifacts.map(({ state, content }) => [state, content]), [['approved', 'Cedar meets Tuesday.']]);
  assert.equal(detail.execution.review, null);
});

test('an interrupted external read is recorded as unknown and cannot complete a restarted step', (t) => {
  const { tasks, id, attemptId, fence } = fixture(t);
  tasks.runner.draft({ ...fence, kind: 'Summary', content: 'Cedar meets Monday.' });
  const receiptId = tasks.runner.reserveReceipt({ id, attemptId, operation: 'read-calendar', target: 'fixture-calendar' });
  const complete = { ...fence, outcome: 'done' as const, notes: '' };
  assert.throws(() => tasks.runner.complete(complete), /wait for the external read/iu);

  tasks.runner.recover();
  assert.equal(tasks.runner.view({ id }).attempt?.state, 'interrupted');
  tasks.runner.finishReceipt({ receiptId, outcome: 'succeeded' });
  const [receipt] = tasks.runner.view({ id }).receipts;
  assert.ok(receipt);
  assert.equal(receipt.receiptId, receiptId);
  assert.equal(receipt.outcome, 'unknown');

  const restarted = tasks.runner.start({ id, engine: 'fixture' });
  assert.throws(() => tasks.runner.complete(complete), /attempt is no longer active/u);
  assert.equal(tasks.runner.active({ id, attemptId: restarted.attemptId })?.attempt, fence.version + 1);
  assert.equal(tasks.detail({ id }).task.status, 'in-progress');
});
