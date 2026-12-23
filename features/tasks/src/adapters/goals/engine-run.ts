import type { GoalStopReason } from '@difm/contracts';
import type { CheckOutcome, GoalChecks } from './checks.ts';
import { isLive, type Kit } from './engine-kit.ts';
import type { Views } from './engine-kit.ts';
import type { GoalRow } from './store.ts';

const withTimeout = <T,>(work: Promise<T>, ms: number, fallback: T) =>
  Promise.race([work, new Promise<T>((resolve) => { setTimeout(() => { resolve(fallback); }, ms).unref?.(); })]);
const allPassed = (outcomes: CheckOutcome[]) => outcomes.every(({ passed }) => passed === true);
const failing = (goal: GoalRow, outcomes: CheckOutcome[]) => outcomes.flatMap((outcome, index) => outcome.passed === true ? [] : [{ index, kind: goal.checks[index]!.kind, outcome }]);

function createCheckRunner({ ports, store }: Kit, checks: GoalChecks) {
  const timeoutMs = ports.timeoutMs ?? 15_000;
  const confirmedIndexes = (goalId: string) => new Set(store.checks(goalId).filter(({ attemptNo, passed }) => attemptNo === 0 && passed).map(({ index }) => index));
  return async (goal: GoalRow, attemptNo: number): Promise<CheckOutcome[]> => {
    const confirmed = confirmedIndexes(goal.id);
    const creator = { goalId: goal.id, scope: goal.scope, subject: goal.subject };
    const outcomes: CheckOutcome[] = [];
    for (const [index, check] of goal.checks.entries()) {
      const unavailable: CheckOutcome = { passed: null, summary: 'The check timed out.', evidence: {} };
      const outcome = check.kind === 'user-confirms' && confirmed.has(index)
        ? { passed: true, summary: `${check.label}: confirmed`, evidence: { confirmed: true } }
        : await withTimeout(checks.run(check, creator, index).catch((error: unknown): CheckOutcome => ({ ...unavailable, summary: unrunnableSummary(check, error) })), timeoutMs, unavailable);
      store.putCheck({ goalId: goal.id, attemptNo, index, passed: outcome.passed, summary: outcome.summary, evidence: JSON.stringify(outcome.evidence), at: ports.now() });
      outcomes.push(outcome);
    }
    return outcomes;
  };
}

export const followUp = (goal: GoalRow, attemptNo: number, outcomes: CheckOutcome[]) => {
  const notDone = failing(goal, outcomes).map(({ outcome }) => outcome.summary).join('; ');
  const head = `Goal follow-up ${attemptNo}/${goal.maxAttempts}`;
  return goal.subject.kind === 'task' ? `${head}. Not done yet: ${notDone}.` : `${head}: ${goal.objective}. Not done yet: ${notDone}.`;
};

function createDecider(kit: Kit) {
  const { ports, store, need, move, stop } = kit;
  const launchContinuation = async (goal: GoalRow, attemptNo: number, outcomes: CheckOutcome[]) => {
    if (goal.subject.kind !== 'task') { ports.changed(); return; }
    const fresh = need(goal.id);
    try {
      const started = await ports.launch.task({ goal: fresh, attemptNo, prompt: followUp(fresh, attemptNo, outcomes) });
      if (started?.taskAttemptId) store.linkTaskAttempt(goal.id, attemptNo, started.taskAttemptId);
      ports.changed();
    } catch (error) {
      store.finishAttempt(goal.id, attemptNo, `launch-failed: ${error instanceof Error ? error.message : 'error'}`.slice(0, 200));
      stop(need(goal.id), 'blocked', 'blocked:needs-person');
    }
  };
  const reserveNext = (goal: GoalRow): number | undefined => {
    const attemptNo = goal.attemptsUsed + 1;
    return store.transaction(() => {
      if (!store.update(goal, { state: 'continuing', stopReason: null, attemptsUsed: attemptNo })) return undefined;
      store.reserve(goal.id, attemptNo);
      return attemptNo;
    });
  };
  const blocker = (goal: GoalRow, outcomes: CheckOutcome[]): { reason: GoalStopReason } | undefined => {
    if (outcomes.some(({ passed }) => passed === null)) return { reason: 'blocked:check-unavailable' };
    const pending = ports.pendingApproval(goal.subject);
    if (pending) return { reason: pending === 'approval' ? 'blocked:approval' : 'blocked:uncertain-write' };
    const open = failing(goal, outcomes);
    if (open.length > 0 && open.every(({ kind }) => kind === 'user-confirms')) return { reason: 'blocked:needs-person' };
  };
  const decide = async (goal: GoalRow, outcomes: CheckOutcome[]) => {
    if (allPassed(outcomes)) { move(goal, 'met', 'met'); return; }
    if (goal.subject.kind === 'task' && ports.taskWaiting?.(goal.subject.taskId)) {
      stop(goal, 'blocked', 'blocked:prerequisites');
      return;
    }
    const blocked = blocker(goal, outcomes);
    if (blocked) { stop(goal, 'blocked', blocked.reason); return; }
    if (goal.deadline !== undefined && ports.now() >= goal.deadline) { move(goal, 'exhausted', 'deadline'); return; }
    if (goal.attemptsUsed >= goal.maxAttempts) { move(goal, 'exhausted', 'exhausted'); return; }
    const next = reserveNext(goal);
    if (next !== undefined) { ports.changed(); await launchContinuation(goal, next, outcomes); }
  };
  return { decide, launchContinuation };
}

export function createRunner(kit: Kit, views: Views, checks: GoalChecks) {
  const { store, need, latestNo, move } = kit;
  const runChecks = createCheckRunner(kit, checks);
  const { decide, launchContinuation } = createDecider(kit);
  /** Called when an attempt settles. A late result for an older attempt is stored but changes nothing. */
  const evaluate = async (goalId: string, { attemptNo }: { attemptNo: number }) => {
    let goal = need(goalId);
    const current = isLive(goal) && attemptNo === latestNo(goalId);
    if (current && goal.state !== 'checking') {
      if (!move(goal, 'checking', null)) return views.view(goalId);
      goal = need(goalId);
    }
    const outcomes = await runChecks(goal, attemptNo);
    store.finishAttempt(goalId, attemptNo, allPassed(outcomes) ? 'checks passed' : 'checks not met');
    const fresh = need(goalId);
    if (current && fresh.state === 'checking') await decide(fresh, outcomes);
    return views.view(goalId);
  };
  /** Evaluates now and stores evidence. Spends no budget and never launches. */
  const check = async (goalId: string) => {
    const goal = need(goalId);
    const outcomes = await runChecks(goal, latestNo(goalId));
    if (isLive(goal) && allPassed(outcomes)) move(goal, 'met', 'met');
    else kit.ports.changed();
    return views.view(goalId);
  };
  return { evaluate, check, launchContinuation };
}
export type Runner = ReturnType<typeof createRunner>;

/** Tell the person which check failed, why, and what to do next. */
function unrunnableSummary(check: GoalRow['checks'][number], error: unknown): string {
  const name = 'label' in check ? check.label : check.kind;
  const why = error instanceof Error ? error.message : 'no detail was given';
  return `The check "${name}" could not run (${why}). Open the task's last run to see why, then tap One more try.`;
}
