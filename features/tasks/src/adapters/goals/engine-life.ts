import type { GoalSpec } from '@difm/contracts';
import { GoalRefusal } from '../../core/goal-refusal.ts';
import type { Kit, Views } from './engine-kit.ts';
import type { Runner } from './engine-run.ts';

const changedRefusal = () => new GoalRefusal('The goal changed. Read goal.get and try again.');

function resumeCheck(need: Kit['need']) {
  // Preparation and dispatch must agree, even if the goal changes while the card is open.
  return (goalId: string, expectedRevision: number) => {
    const goal = need(goalId);
    if (goal.revision !== expectedRevision) throw changedRefusal();
    if (goal.state === 'met' || goal.state === 'cancelled') throw new GoalRefusal('This goal is finished. Set a new goal instead.');
    if (goal.state === 'active' || goal.state === 'checking' || goal.state === 'continuing') throw new GoalRefusal('This goal is still running.');
    return goal;
  };
}

export function createLifecycle(kit: Kit, views: Views, runner: Runner) {
  const { ports, store, need, latestNo, move } = kit;
  const replaceable = (spec: GoalSpec, expectedRevision?: number) => {
    const existing = store.live(spec.subject);
    if (existing && expectedRevision === undefined) throw new GoalRefusal(`This ${spec.subject.kind} already has a goal. Pass expectedRevision ${existing.revision} to replace it.`);
    if (existing && existing.revision !== expectedRevision) throw changedRefusal();
    return existing;
  };
  const set = (spec: GoalSpec, { caller, scope, expectedRevision }: { caller: 'user' | 'agent'; scope: string; expectedRevision?: number }) => {
    if (!ports.subjectExists(spec.subject)) throw new GoalRefusal('That task or chat does not exist.');
    for (const item of spec.checks) {
      const refusal = ports.checks.validate(item);
      if (refusal) throw new GoalRefusal(refusal);
    }
    const existing = replaceable(spec, expectedRevision);
    const id = ports.newId();
    store.transaction(() => {
      if (existing && !store.update(existing, { state: 'cancelled', stopReason: 'cancelled' })) throw changedRefusal();
      const taskAttemptId = spec.subject.kind === 'task' ? ports.runningTaskAttempt?.(spec.subject.taskId) : undefined;
      store.insert({ id, scope, subject: spec.subject, objective: spec.objective, checks: spec.checks, maxAttempts: spec.maxAttempts, deadline: spec.deadline, createdBy: caller, taskAttemptId });
    });
    ports.changed();
    return views.view(id);
  };
  const checkResume = resumeCheck(need);
  const resume = async (goalId: string, { addAttempts, expectedRevision }: { addAttempts: number; expectedRevision: number }) => {
    const goal = checkResume(goalId, expectedRevision);
    if (!move(goal, 'active', null, { maxAttempts: Math.min(10, goal.maxAttempts + addAttempts) })) throw changedRefusal();
    return runner.evaluate(goalId, { attemptNo: latestNo(goalId) });
  };
  const cancel = (goalId: string) => {
    const goal = need(goalId);
    if (store.live(goal.subject)?.id === goal.id) move(goal, 'cancelled', 'cancelled');
    return views.view(goalId);
  };
  const markDone = async (goalId: string, checkIndex: number) => {
    const goal = need(goalId);
    if (goal.checks[checkIndex]?.kind !== 'user-confirms') throw new GoalRefusal('That check does not need a person to confirm it.');
    store.putCheck({ goalId, attemptNo: 0, index: checkIndex, passed: true, summary: 'Confirmed by a person.', evidence: '{"confirmed":true}', at: ports.now() });
    if (store.live(goal.subject)?.id !== goal.id) return views.view(goalId);
    return runner.evaluate(goalId, { attemptNo: latestNo(goalId) });
  };
  return { set, checkResume, resume, cancel, markDone };
}
