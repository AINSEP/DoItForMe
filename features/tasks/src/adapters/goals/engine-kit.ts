import type { GoalStopReason, GoalSubject, GoalView } from '@difm/contracts';
import { type EnginePorts } from './engine-types.ts';
import { GoalRefusal } from '../../core/goal-refusal.ts';
import { liveStates, type GoalRow } from './store.ts';

export const isLive = (goal: GoalRow) => liveStates.includes(goal.state);

export function createKit(ports: EnginePorts) {
  const { store, changed } = ports;
  const need = (goalId: string) => {
    const goal = store.get(goalId);
    if (!goal) throw new GoalRefusal('That goal does not exist.');
    return goal;
  };
  const latestNo = (goalId: string) => store.attempts(goalId).at(-1)?.attemptNo ?? 1;
  const move = (goal: GoalRow, state: GoalRow['state'], stopReason: GoalStopReason | null, extra: { attemptsUsed?: number; maxAttempts?: number } = {}) => {
    const moved = store.update(goal, { state, stopReason, ...extra });
    if (moved) changed();
    return moved;
  };
  const stop = (goal: GoalRow, state: GoalRow['state'], reason: GoalStopReason, finish?: () => void) => {
    const stopped = store.transaction(() => {
      if (!store.update(goal, { state, stopReason: reason })) return false;
      finish?.();
      return true;
    });
    if (!stopped) return;
    changed();
    if (reason.startsWith('blocked')) ports.notify?.({ goal, reason });
  };
  return { ports, store, need, latestNo, move, stop };
}
export type Kit = ReturnType<typeof createKit>;

export function createViews({ store, need, ports }: Kit) {
  const view = (goalId: string): GoalView => {
    const goal = need(goalId);
    const rows = store.checks(goalId).filter(({ attemptNo }) => attemptNo > 0);
    // A reservation exists even before the first task run, and may outlive the runner.
    const running = goal.subject.kind === 'task' && (goal.state === 'active' || goal.state === 'continuing')
      ? Boolean(ports.runningTaskAttempt?.(goal.subject.taskId)) : undefined;
    return { running, id: goal.id, subject: goal.subject, objective: goal.objective, state: goal.state, ...(goal.stopReason ? { stopReason: goal.stopReason } : {}),
      attemptsUsed: goal.attemptsUsed, maxAttempts: goal.maxAttempts, ...(goal.deadline === undefined ? {} : { deadline: goal.deadline }), revision: goal.revision,
      checks: goal.checks.map((item, index) => {
        const last = rows.find((row) => row.index === index);
        return { index, kind: item.kind, label: 'label' in item ? item.label : item.kind,
          ...(last ? { lastResult: { passed: last.passed, summary: last.summary, attemptNo: last.attemptNo, at: last.at } } : {}) };
      }),
      attempts: store.attempts(goalId).map(({ attemptNo, kind, reservedAt, finishedAt, outcome }) => ({ attemptNo, kind, startedAt: reservedAt,
        ...(finishedAt === undefined ? {} : { finishedAt }), ...(outcome === undefined ? {} : { outcome }) })) };
  };
  const find = ({ goalId, subject }: { goalId?: string; subject?: GoalSubject }) => {
    const goal = goalId ? store.get(goalId) : subject && (store.live(subject) ?? store.latest(subject));
    if (!goal) throw new GoalRefusal('No goal found.');
    return view(goal.id);
  };
  const list = ({ state, subjectKind, limit }: { state?: GoalRow['state']; subjectKind?: 'task' | 'chat'; limit: number }) =>
    store.all().filter((goal) => (!state || goal.state === state) && (!subjectKind || goal.subject.kind === subjectKind)).slice(0, limit).map(({ id }) => view(id));
  return { view, find, list };
}
export type Views = ReturnType<typeof createViews>;
