import type { TaskUi } from '../ui.ts';
import type { InventoryBridge } from '../ui.ts';
import { RunPicker } from './RunPicker.tsx';
import { useState } from 'react';
import type { AttemptState, Receipt, Review } from '@difm/contracts';
import { taskExecutionInput, type TaskExecutionInput } from '@difm/contracts';
import type { ListedTaskType, TaskArtifact, TaskDetail } from '@difm/contracts';

type Dispatch = (input: TaskExecutionInput) => void;
const attemptLabels: Record<AttemptState, string> = {
  running: 'Agent running', waiting: 'Waiting on you', ready: 'Ready for you to finish', done: 'Run completed',
  skipped: 'Task skipped', failed: 'Run failed', interrupted: 'Run interrupted', rejected: 'Review rejected',
};
const closedStatuses = new Set(['skipped', 'ready-to-submit', 'submitted', 'follow-up', 'done']);

function EditReview({ ui, id, review, drafts, busy, dispatch, type }: {
  id: string; review: Review; drafts: readonly TaskArtifact[]; busy: boolean; dispatch: Dispatch; type: ListedTaskType;
} & { ui: TaskUi }) {
  const { usePluginText, useT } = ui;
  const t = useT();
  const typeText = usePluginText(type.i18n);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const changed = drafts.filter((draft) => Object.hasOwn(edits, draft.id) && edits[draft.id]?.trim() !== draft.content);
  const apply = () => dispatch({ id, action: 'edit', approvalId: review.approvalId,
    edits: changed.map((draft) => ({ id: draft.id, content: edits[draft.id] ?? draft.content })) });
  return <fieldset className="difm-task-section" disabled={busy}>
    <legend>{t('Edit drafts')}</legend>
    {drafts.map((draft) => <label key={draft.id}>{typeText(draft.kind)}
      <textarea required rows={8} maxLength={16_000} value={edits[draft.id] ?? draft.content}
        onChange={(event) => {
          const value = event.target.value;
          setEdits((previous) => ({ ...previous, [draft.id]: value }));
        }} />
    </label>)}
    <button type="button" className="difm-button is-primary"
      disabled={!changed.length || changed.some((draft) => !edits[draft.id]?.trim())} onClick={apply}>{t('Save edits and continue')}</button>
  </fieldset>;
}

type ReviewProps = { detail: TaskDetail; type: ListedTaskType; review: Review; busy: boolean; dispatch: Dispatch };

function ReviewActions({ ui, id, review, busy, disabled, editing, canEdit, toggleEdit, dispatch }: {
  id: string; review: Review; busy: boolean; disabled: boolean;
  editing: boolean; canEdit: boolean; toggleEdit: () => void; dispatch: Dispatch;
} & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const target = { id, approvalId: review.approvalId };
  const expired = review.expiresAt <= Date.now();
  const approved = review.state === 'approved';
  const action = approved ? { id, action: 'run' } as const : { ...target, action: 'approve' } as const;
  return <div className="difm-page-actions">
    {!expired && <button type="button" className="difm-button is-primary" disabled={disabled || editing}
      onClick={() => dispatch(action)}>{approved ? t('Continue') : t('Approve and continue')}</button>}
    <button type="button" className="difm-button" disabled={busy}
      onClick={() => dispatch({ ...target, action: 'reject' })}>{t('Reject')}</button>
    {canEdit && <button type="button" className="difm-button" disabled={disabled} onClick={toggleEdit}>
      {editing ? t('Cancel edits') : t('Edit and continue')}</button>}
    <button type="button" className="difm-button" disabled={disabled}
      onClick={() => dispatch({ ...target, action: 'refresh' })}>{t('Refresh review')}</button>
  </div>;
}

function ReviewButtons({ ui, detail, type, review, busy, dispatch }: ReviewProps & { ui: TaskUi }) {
  const { reviewReference, useFormats, usePluginText } = ui;
  const { t, date } = useFormats();
  const typeText = usePluginText(type.i18n);
  const [editing, setEditing] = useState(false);
  const { id } = detail.task;
  const drafts = detail.artifacts.filter(({ state }) => state === 'draft');
  const expired = review.expiresAt <= Date.now();
  const canEdit = review.state === 'pending' && !expired && drafts.length > 0;
  const disabled = busy || !type.enabled;
  return <section className="difm-task-section">
    <h3>{typeText(type.steps.find(({ key }) => key === review.key)?.label ?? "Review task")}</h3>
    <p>{expired ? t('This request expired. Refresh it to review the current task.') :
      t('Review the task and its drafts before continuing. Expires {v1}.', { v1: date(review.expiresAt, { dateStyle: 'medium', timeStyle: 'short' }) })}</p>
    <small>{t('Review reference')}{' '}{reviewReference({ id: review.approvalId })}</small>
    <ReviewActions ui={ui} {...{ id, review, busy, disabled, editing, canEdit, dispatch }} toggleEdit={() => setEditing((value) => !value)} />
    {editing && canEdit && <EditReview ui={ui} id={id} review={review} drafts={drafts} type={type} busy={disabled} dispatch={dispatch} />}
  </section>;
}

function Receipts({ ui, receipts }: { receipts: readonly Receipt[] } & { ui: TaskUi }) {
  const { useFormats } = ui;
  const { t, date } = useFormats();
  if (!receipts.length) return null;
  return <details>
    <summary>{t('External action receipts')}</summary>
    <ul>{receipts.map(({ receiptId, at, action, target, outcome }) => <li key={receiptId}>
      {action} ({target.slice(0, 12)}) · {t(outcome)} · <time dateTime={new Date(at).toISOString()}>{date(at, { dateStyle: 'medium', timeStyle: 'short' })}</time>
    </li>)}</ul>
  </details>;
}

function RunButton({ ui, detail, type, dispatch, busy, chat }: {
  detail: TaskDetail; type: ListedTaskType; dispatch: Dispatch; busy: boolean; chat?: InventoryBridge;
} & { ui: TaskUi }) {
  const state = detail.execution?.attempt?.state;
  const eligible = type.enabled && !closedStatuses.has(detail.task.status) && !type.humanStatuses.includes(detail.task.status);
  if (!eligible || state === 'running' || detail.execution?.review) return null;
  return <RunPicker ui={ui} id={detail.task.id} retry={Boolean(state)} busy={busy} dispatch={dispatch} chat={chat} />;
}

export function TaskRunControls({ ui, detail, type, chat }: { detail: TaskDetail; type: ListedTaskType; chat?: InventoryBridge } & { ui: TaskUi }) {
  const { useT, useTaskAction } = ui;
  const t = useT();
  const { run, busy, error } = useTaskAction();
  const dispatch: Dispatch = (input) => run({ work: async () => {
    const checked = taskExecutionInput.parse(input);
    if (checked.action === 'run') {
      const { action: _action, ...target } = checked;
      await ui.invoke('task.run', target);
    } else if (checked.action === 'refresh') {
      await ui.invoke('taskRun.refresh', { id: checked.id, approvalId: checked.approvalId });
    } else {
      const { id, approvalId } = checked;
      await ui.invoke('taskRun.review', checked.action === 'edit' ? { id, approvalId, decision: 'edit', edits: checked.edits }
        : { id, approvalId, decision: checked.action });
    }
  } });
  const { attempt, review, receipts } = detail.execution ?? {};
  const showAttempt = attempt && (attempt.state !== 'ready' || detail.task.status === 'ready-to-submit');
  return <div className="difm-task-section difm-task-run">
    {showAttempt && <p role="status">{t(attemptLabels[attempt.state])} · {t(attempt.engine === 'codex' ? 'Codex' : 'Claude')}</p>}
    {error && <p role="alert">{t(error)}</p>}
    {review && <ReviewButtons ui={ui} key={review.approvalId} {...{ detail, type, review, busy, dispatch }} />}
    <RunButton ui={ui} {...{ detail, type, dispatch, busy, chat }} />
    {receipts && <Receipts ui={ui} receipts={receipts} />}
  </div>;
}
