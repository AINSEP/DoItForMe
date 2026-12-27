import { useCallback, useState, type FormEvent, type MouseEvent } from 'react';
import type { GoalView, TasksBridge } from '@difm/contracts';
import type { TaskUi } from '../ui.ts';
import { taskDependencyCopy } from '../../core/tasks-i18n.ts';
import './goals.css';

const live = new Set(['active', 'checking', 'continuing', 'blocked']);
const stateLabels: Record<GoalView['state'], string> = {
  active: 'Working on it', checking: 'Checking', continuing: 'Trying again', met: 'Goal met', exhausted: 'Out of tries', blocked: 'Blocked', cancelled: 'Cancelled',
};
const blockedLabels: Record<string, string> = {
  'blocked:prerequisites': taskDependencyCopy.waiting,
  'blocked:no-window': 'Open the chat to continue', 'blocked:approval': 'Waiting for your approval', 'blocked:check-unavailable': 'A check could not run',
  'blocked:uncertain-write': 'The last try may have half finished', 'blocked:plugin-disabled': 'A needed plugin is off', 'blocked:needs-person': 'Needs you',
};

function GoalForm({ ui, taskId, onDone }: { ui: TaskUi; taskId: string; onDone: () => void }) {
  const t = ui.useT();
  const { busy, error, run } = ui.useTaskAction();
  const [objective, setObjective] = useState('');
  const [tries, setTries] = useState(3);
  const submit = (event: FormEvent | MouseEvent) => {
    event.preventDefault();
    run({ work: async () => {
      await ui.invoke('goal.set', { subject: { kind: 'task', taskId }, objective: objective.trim(), checks: [{ kind: 'task.done', taskId }], maxAttempts: tries });
      onDone();
    } });
  };
  return <form className="difm-goal-form" onSubmit={submit}>
    <label>{t('What should be true when it is done?')}
      <input value={objective} maxLength={500} required onChange={(event) => setObjective(event.target.value)} /></label>
    <label>{t('Tries, counting the first')}
      <input type="number" min={1} max={10} value={tries} onChange={(event) => setTries(Number(event.target.value) || 1)} /></label>
    <ui.IconButton className="difm-button" label={t('Set goal')} icon="flag-line" disabled={busy || !objective.trim()} onClick={submit} />
    <ui.IconButton className="difm-button" label={t('Cancel')} icon="close-line" onClick={onDone} />
    {error && <p role="alert">{t(error)}</p>}
  </form>;
}

function GoalActions({ ui, goal, refresh }: { ui: TaskUi; goal: GoalView; refresh: () => void }) {
  const t = ui.useT();
  const { busy, error, run } = ui.useTaskAction();
  const act = (work: () => Promise<unknown>) => run({ work: async () => { await work(); refresh(); } });
  const confirm = goal.checks.find(({ kind, lastResult }) => kind === 'user-confirms' && !lastResult?.passed);
  const isLive = live.has(goal.state);
  return <span className="difm-goal-actions">
    {isLive && <ui.IconButton className="difm-button" label={t('Check now')} icon="refresh-line" disabled={busy}
      onClick={() => act(() => ui.invoke('goal.check', { goalId: goal.id }))} />}
    {isLive && confirm && <ui.IconButton className="difm-button" label={t('Mark done')} icon="check-line" disabled={busy}
      onClick={() => act(() => ui.invoke('goal.markDone', { goalId: goal.id, checkIndex: confirm.index }))} />}
    {(goal.state === 'blocked' || goal.state === 'exhausted') &&
      <ui.IconButton className="difm-button" label={t('One more try')} icon="repeat-line" disabled={busy}
        onClick={() => act(() => ui.invoke('goal.resume', { goalId: goal.id, addAttempts: goal.state === 'exhausted' ? 1 : 0, expectedRevision: goal.revision }))} />}
    {isLive && <ui.IconButton className="difm-button" label={t('Stop trying')} icon="stop-circle-line" disabled={busy}
      onClick={() => act(() => ui.invoke('goal.cancel', { goalId: goal.id }))} />}
    {error && <span role="alert">{t(error)}</span>}
  </span>;
}

function GoalRow({ ui, goal, refresh }: { ui: TaskUi; goal: GoalView; refresh: () => void }) {
  const t = ui.useT();
  const why = goal.stopReason ? blockedLabels[goal.stopReason] : undefined;
  return <div className="difm-goal-row" data-state={goal.state} title={goal.objective}>
    <ui.Glyph name="flag-line" />
    <span className="difm-goal-text">{goal.objective}</span>
    <span className="difm-goal-state">{t(goal.running === false ? 'Waiting for a try' : stateLabels[goal.state])}{why ? ' · ' + t(why) : ''}</span>
    <span className="difm-goal-tries">{t('{used} of {max} tries', { used: goal.attemptsUsed, max: goal.maxAttempts })}</span>
    <GoalActions ui={ui} goal={goal} refresh={refresh} />
  </div>;
}

/**
 * A task's goal in two places: the flag that sets one belongs with the page's other icon actions,
 * while the form and a live goal's progress need a full row under the title.
 */
export function useGoalSlots({ ui, bridge, taskId }: { ui: TaskUi; bridge: TasksBridge; taskId: string }) {
  const t = ui.useT();
  const read = useCallback(async () => {
    try { return await ui.invoke('goal.get', { subject: { kind: 'task', taskId } }); } catch (error) { if (error instanceof Error && /no goal/iu.test(error.message)) return null; throw error; }
  }, [ui, taskId]);
  const { data: goal, refresh } = ui.useTaskQuery({ bridge, read });
  const [setting, setSetting] = useState(false);
  if (goal === undefined) return { action: null, panel: null };
  if (setting) return { action: null, panel: <GoalForm ui={ui} taskId={taskId} onDone={() => { setSetting(false); refresh(); }} /> };
  if (!goal || goal.state === 'cancelled') {
    return { action: <ui.IconButton className="difm-icon-button" label={t('Set a goal')} icon="flag-line" onClick={() => setSetting(true)} />, panel: null };
  }
  return { action: null, panel: <GoalRow ui={ui} goal={goal} refresh={refresh} /> };
}
