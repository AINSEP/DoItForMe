import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { taskTypeDefinition } from '@difm/contracts';
import { taskInterruptionCopy } from '../../core/task-runner-i18n.ts';
import { eventLinksDdl } from '../event-links/testing/event-links-ddl.ts';
import { createTaskService } from './service.ts';

function fixture(t: TestContext, workOnly = false, protectedRestarts = false) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(eventLinksDdl);
  let now = Date.parse('2026-12-19T12:00:00Z');
  const open = () => createTaskService({
    db, liveTask: '1', changed: () => {},
    pluginState: () => ({ enabled: true, taskTypeIds: ['weekly-summary'] }),
  }, { now: () => new Date(now).toISOString() });
  const tasks = open();
  tasks.types.register({ pluginId: 'fixture', definitions: [taskTypeDefinition.parse({
    id: 'weekly-summary', name: 'Weekly summary', plural: 'Weekly summaries', fields: [],
    artifacts: ['Summary'],
    ...(protectedRestarts ? { humanStatuses: ['drafting', 'new', 'screening', 'waiting-on-you'] } : {}),
    steps: workOnly ? [{ key: 'collect', label: 'Collect notes' }, { key: 'write', label: 'Write summary' }] : [
      { key: 'draft', label: 'Draft summary', draftKinds: ['Summary'] },
      { key: 'review', label: 'Review summary', humanOnly: true, requiredBeforeReady: true },
      { key: 'send', label: 'Send summary', humanOnly: true },
    ],
  })] });
  const { id } = tasks.create({ actor: 'user', input: { typeId: 'weekly-summary', title: 'Write the Cedar weekly summary', status: protectedRestarts ? 'in-progress' : 'new' } });
  const { attemptId } = tasks.runner.start({ id, engine: 'fixture' });
  const step = tasks.runner.active({ id, attemptId });
  assert.ok(step);
  return {
    tasks, id, attemptId, db, open, fence: { id, attemptId, key: step.key, version: step.attempt },
    advance: (ms: number) => { now += ms; },
  };
}

test('stored task types still load without exposing the retired external-tool flag', (t) => {
  const { tasks, db, open } = fixture(t);
  const typeId = 'weekly-summary';
  const { pluginId, ...definition } = tasks.types.get({ id: typeId });
  const stored = JSON.stringify({ ...definition, readOnlyExternalTools: true });
  db.prepare('UPDATE task_types SET definition = ? WHERE id = ?').run(stored, typeId);

  const reopened = open();
  const type = reopened.types.requireEnabled({ id: typeId });
  assert.equal(Object.hasOwn(type, 'readOnlyExternalTools'), false);
  assert.equal(type.pluginId, pluginId);
  assert.deepEqual(type.steps, definition.steps);
  assert.equal(db.prepare('SELECT definition FROM task_types WHERE id = ?').get(typeId)?.['definition'], stored);
  assert.throws(() => taskTypeDefinition.parse({ ...definition, unknownSetting: true }), /unknownSetting/u);
});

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
  assert.equal(tasks.detail({ id }).task.status, 'drafting');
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

test('startup settles the interrupted attempt once and keeps completed work for manual restart', (t) => {
  const { tasks, id, attemptId, fence, open, db } = fixture(t, true);
  tasks.runner.complete({ ...fence, outcome: 'done', notes: '' });
  assert.equal(tasks.runner.active({ id, attemptId })?.key, 'write');

  const firstRestart = open();
  const recovered = firstRestart.detail({ id });
  assert.equal(recovered.task.status, 'drafting');
  assert.equal(recovered.execution.attempt?.state, 'interrupted');
  assert.deepEqual(recovered.steps.map(({ key, state }) => [key, state]), [['collect', 'done'], ['write', 'failed']]);
  const countInterruptions = (service: typeof tasks) => service.detail({ id }).events.filter(
    ({ message }) => message === taskInterruptionCopy.recovered,
  ).length;
  assert.equal(countInterruptions(firstRestart), 1);

  // Older versions settled the attempt and wrote its activity but kept In progress.
  db.prepare("UPDATE tasks SET status = 'in-progress' WHERE id = ?").run(id);
  const legacyRestart = open();
  assert.equal(legacyRestart.detail({ id }).task.status, 'drafting');
  const secondRestart = open();
  assert.equal(secondRestart.runner.view({ id }).attempt?.attemptId, attemptId);
  assert.equal(countInterruptions(secondRestart), 1);

  secondRestart.update({ input: { id, status: 'in-progress' }, actor: 'user' });
  assert.equal(open().detail({ id }).task.status, 'in-progress');
  const fresh = secondRestart.runner.start({ id, engine: 'fixture', actor: 'user' });
  assert.notEqual(fresh.attemptId, attemptId);
  assert.equal(secondRestart.runner.active(fresh)?.key, 'write');
});

test('recovery moves an interrupted task that requires a person into review once', (t) => {
  const { id, open, advance } = fixture(t, true, true);
  advance(1_000);
  const first = open().detail({ id }).task;
  assert.equal(first.status, 'waiting-on-you');
  assert.equal(first.reason, taskInterruptionCopy.needsReview);
  advance(1_000);
  assert.equal(open().detail({ id }).task.updatedAt, first.updatedAt);
});

import { bindWeeklyTasks } from '../action-items/weekly.ts';

test('free-form task logs cannot move a completion into a later week', t => {
  const { tasks, db, advance } = fixture(t, true);
  const weekly = bindWeeklyTasks({ db, now: () => Date.parse('2026-12-27T12:00:00Z'),
    review: { pendingPage: () => ({ items: [], truncated: false }) }, forAssistant: task => task });
  const { id } = tasks.create({ actor: 'user', input: { typeId: 'weekly-summary', title: 'Complete', status: 'new' } });
  tasks.update({ actor: 'user', input: { id, status: 'done' } });
  const day = (date: string) => weekly({ since: date, until: date }).done.map(row => row.id);
  assert.deepEqual(day('2026-12-19'), [id]);
  advance(8 * 86_400_000);
  tasks.log({ input: { id, message: 'Status changed from new to done.' } });
  assert.deepEqual(day('2026-12-27'), []);
  assert.deepEqual(day('2026-12-19'), [id]);
});
