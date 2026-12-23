import type { GoalSubject } from '@difm/contracts';
import type { CheckOutcome } from './checks.ts';
import type { Kit } from './engine-kit.ts';
import type { Runner } from './engine-run.ts';
import type { GoalRow } from './store.ts';

type Attempt = ReturnType<Kit['store']['attempts']>[number];

function awaitsSettlement(goal: GoalRow, last: Attempt | undefined, attemptId?: string) {
  if (!last || last.finishedAt !== undefined || goal.state === 'blocked') return false;
  if (goal.subject.kind === 'chat') return goal.state !== 'continuing';
  return !(attemptId && last.taskAttemptId && last.taskAttemptId !== attemptId);
}

function blockInterruptedGoal({ store, stop }: Kit, goal: GoalRow, attemptId: string) {
  const last = store.attempts(goal.id).at(-1);
  if (goal.state === 'blocked' || last?.taskAttemptId !== attemptId || last.finishedAt !== undefined) return;
  stop(goal, 'blocked', 'blocked:uncertain-write', () => store.finishAttempt(goal.id, last.attemptNo, 'interrupted'));
}

function recoverInterruptedTasks(kit: Kit) {
  const { ports, store } = kit;
  for (const goal of store.inStates(['active', 'checking', 'continuing'])) {
    if (goal.subject.kind !== 'task') continue;
    const id = ports.interruptedTaskAttempt?.(goal.subject.taskId);
    if (id) blockInterruptedGoal(kit, goal, id);
  }
}

function bindTaskInterruption(kit: Kit) {
  return (taskId: string, attemptId: string) => {
    const goal = kit.store.live({ kind: 'task', taskId });
    if (goal) blockInterruptedGoal(kit, goal, attemptId);
  };
}

function bindStarted({ store }: Kit) {
  return (taskId: string, attemptId: string) => {
    const goal = store.live({ kind: 'task', taskId });
    if (!goal || (goal.state !== 'active' && goal.state !== 'continuing')) return;
    const last = store.attempts(goal.id).at(-1);
    if (last && last.finishedAt === undefined) store.linkTaskAttempt(goal.id, last.attemptNo, attemptId);
  };
}

export function createContinuations(kit: Kit, runner: Runner) {
  const { ports, store, need, latestNo, stop } = kit;
  const windowWaitMs = ports.windowWaitMs ?? 60_000;
  /** The renderer showing the chat calls this. Exactly one caller wins the attempt. */
  const claimContinuation = (goalId: string, attemptNo: number, claimer: string) => {
    const goal = need(goalId);
    if (goal.state !== 'continuing' || goal.subject.kind !== 'chat' || attemptNo !== latestNo(goalId)) return { won: false as const };
    if (!store.claim(goalId, attemptNo, claimer)) return { won: false as const };
    kit.move(goal, 'active', null);
    const notDone = store.checks(goalId).filter(({ attemptNo: no, passed }) => no === attemptNo - 1 && passed !== true).map(({ summary }) => summary).join('; ');
    return { won: true as const, prompt: `Goal follow-up ${attemptNo}/${goal.maxAttempts}: ${goal.objective}. Not done yet: ${notDone || 'see the checks'}.` };
  };
  const unclaimed = (goal: GoalRow, last: Attempt | undefined): last is Attempt =>
    goal.subject.kind === 'chat' && last !== undefined && last.claimedAt === undefined && ports.now() - last.reservedAt >= windowWaitMs;
  /** A chat goal waits for a window to claim its follow-up; after the wait it stops as blocked. */
  const expireUnclaimed = () => {
    for (const goal of store.inStates(['continuing'])) {
      const last = store.attempts(goal.id).at(-1);
      if (!unclaimed(goal, last)) continue;
      store.finishAttempt(goal.id, last.attemptNo, 'no window');
      stop(goal, 'blocked', 'blocked:no-window');
    }
  };
  /** A task attempt or chat turn settled. Finds the goal's current attempt and evaluates it. */
  const settled = async (subject: GoalSubject, attemptId?: string) => {
    const goal = store.live(subject);
    const last = goal && store.attempts(goal.id).at(-1);
    if (!goal || !awaitsSettlement(goal, last, attemptId)) return;
    if (attemptId) store.linkTaskAttempt(goal.id, last!.attemptNo, attemptId);
    await runner.evaluate(goal.id, { attemptNo: last!.attemptNo });
  };
  const resumeContinuation = async (goal: GoalRow) => {
    const last = store.attempts(goal.id).at(-1);
    if (goal.subject.kind !== 'task' || !last || last.taskAttemptId || ports.runningTaskAttempt?.(goal.subject.taskId)) return;
    const previous = store.checks(goal.id).filter(({ attemptNo }) => attemptNo === last.attemptNo - 1)
      .map(({ passed, summary }): CheckOutcome => ({ passed, summary, evidence: {} }));
    await runner.launchContinuation(goal, last.attemptNo, previous);
  };
  const recover = async () => {
    recoverInterruptedTasks(kit);
    for (const goal of store.inStates(['checking'])) await runner.evaluate(goal.id, { attemptNo: latestNo(goal.id) });
    for (const goal of store.inStates(['continuing'])) await resumeContinuation(goal);
    ports.changed();
  };
  return { claimContinuation, expireUnclaimed, settled, recover, interruptTask: bindTaskInterruption(kit), startTask: bindStarted(kit) };
}
