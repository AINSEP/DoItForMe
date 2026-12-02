import { useFormats } from '../../i18n/index.ts';
import { usePluginText } from '../../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import type { AttemptState, Receipt, Review } from '@difm/tasks';
import { reviewReference } from '../../../contracts/messaging.ts';
import type { TaskExecutionInput } from '../../../contracts/task-execution.ts';
import type { ListedTaskType, TaskArtifact, TaskDetail, TasksBridge } from '../../../contracts/tasks.ts';
import { useTaskAction } from '../tasks/task-query.ts';

type Dispatch = (input: TaskExecutionInput) => void;
const attemptLabels: Record<AttemptState, string> = {
  running: 'Agent running', waiting: 'Waiting on you', ready: 'Ready for you to finish', done: 'Run completed',
  skipped: 'Task skipped', failed: 'Run failed', interrupted: 'Run interrupted', rejected: 'Review rejected',
};
const closedStatuses = new Set(['skipped', 'ready-to-submit', 'submitted', 'follow-up', 'done']);

function EditReview({ id, review, drafts, busy, dispatch, type }: {
  id: string; review: Review; drafts: readonly TaskArtifact[]; busy: boolean; dispatch: Dispatch; type: ListedTaskType;
}) {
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

function ReviewActions({ id, review, busy, disabled, editing, canEdit, toggleEdit, dispatch }: {
  id: string; review: Review; busy: boolean; disabled: boolean;
  editing: boolean; canEdit: boolean; toggleEdit: () => void; dispatch: Dispatch;
}) {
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

function ReviewButtons({ detail, type, review, busy, dispatch }: ReviewProps) {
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
    <ReviewActions {...{ id, review, busy, disabled, editing, canEdit, dispatch }} toggleEdit={() => setEditing((value) => !value)} />
    {editing && canEdit && <EditReview id={id} review={review} drafts={drafts} type={type} busy={disabled} dispatch={dispatch} />}
  </section>;
}

function Receipts({ receipts }: { receipts: readonly Receipt[] }) {
  const { t, date } = useFormats();
  if (!receipts.length) return null;
  return <details>
    <summary>{t('External action receipts')}</summary>
    <ul>{receipts.map(({ receiptId, at, action, target, outcome }) => <li key={receiptId}>
      {action} ({target.slice(0, 12)}) · {t(outcome)} · <time dateTime={new Date(at).toISOString()}>{date(at, { dateStyle: 'medium', timeStyle: 'short' })}</time>
    </li>)}</ul>
  </details>;
}

function RunButton({ detail, type, dispatch, busy }: {
  detail: TaskDetail; type: ListedTaskType; dispatch: Dispatch; busy: boolean;
}) {
  const t = useT();
  const state = detail.execution?.attempt?.state;
  const eligible = type.enabled && !closedStatuses.has(detail.task.status) && !type.humanStatuses.includes(detail.task.status);
  if (!eligible || state === 'running' || detail.execution?.review) return null;
  return <div className="difm-page-actions">
    <button type="button" className="difm-button is-primary" disabled={busy}
      onClick={() => dispatch({ id: detail.task.id, action: 'run' })}>{state ? t('Run again') : t('Run')}</button>
    <small>{t('Uses the engine selected in the assistant picker.')}</small>
  </div>;
}

export function TaskRunControls({ detail, type, bridge }: { detail: TaskDetail; type: ListedTaskType; bridge: TasksBridge }) {
  const t = useT();
  const { run, busy, error } = useTaskAction();
  const dispatch: Dispatch = (input) => run({ work: () => bridge.execute(input) });
  const { attempt, review, receipts } = detail.execution ?? {};
  const showAttempt = attempt && (attempt.state !== 'ready' || detail.task.status === 'ready-to-submit');
  return <div className="difm-task-section">
    {showAttempt && <p role="status">{t(attemptLabels[attempt.state])} · {t(attempt.engine === 'codex' ? 'Codex' : 'Claude')}</p>}
    {error && <p role="alert">{t(error)}</p>}
    {review && <ReviewButtons key={review.approvalId} {...{ detail, type, review, busy, dispatch }} />}
    <RunButton {...{ detail, type, dispatch, busy }} />
    {receipts && <Receipts receipts={receipts} />}
  </div>;
}
