import type { EventTaskSource } from '../../core/event-links/types.ts';
import { eventLinkTaskCopy } from '../../core/tasks-i18n.ts';
import type { TaskUi } from '../ui.ts';
import type { InventoryBridge } from '../ui.ts';
import { useCallback, useState, type ReactNode } from 'react';
import { stepState, taskStatus, type ListedTaskType, type Task, type TaskDetail, type TaskStep, type TasksBridge } from '@difm/contracts';
import { TaskRunControls } from './TaskRunControls.tsx';
import { displayStatus } from './TaskBoard.tsx';
import { TaskDetailDependencies } from './TaskDependencies.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { useGoalSlots } from '../goals/GoalStatus.tsx';

import type { TaskLibrary } from '../ui.ts';

type DetailPorts = { detail: TaskDetail; type: ListedTaskType; bridge: TasksBridge };
type UpdateStep = (input: { step: TaskStep; state: TaskStep['state'] }) => void;
const stepLabels: Record<TaskStep['state'], string> = {
  todo: 'To do', doing: 'In progress', 'waiting-on-you': 'Waiting on you', done: 'Done', failed: 'Failed',
};

function StepRow({ ui, step, type, onChange, busy }: { step: TaskStep; type: ListedTaskType; onChange: UpdateStep; busy: boolean } & { ui: TaskUi }) {
  const { usePluginText, useT } = ui;
  const t = useT();
  const typeText = usePluginText(type.i18n);
  const definition = type.steps.find(({ key }) => key === step.key);
  return <li className="difm-task-step"><div className="difm-task-step-row">
    <span>{definition ? typeText(definition.label) : step.key}{step.notes && <small>{step.notes}</small>}</span>
    {definition ? <select aria-label={typeText(definition.label)} value={step.state} disabled={busy}
      onChange={(event) => onChange({ step, state: stepState.parse(event.target.value) })}>
      {stepState.options.map((state) => <option key={state} value={state}>{t(stepLabels[state])}</option>)}
    </select> : <span>{t(stepLabels[step.state])}</span>}
  </div></li>;
}

function visibleSteps({ steps, type }: { steps: TaskStep[]; type: ListedTaskType }): TaskStep[] {
  const stored = new Map(steps.map((step) => [step.key, step]));
  const current = type.steps.map(({ key }): TaskStep => stored.get(key) ?? { key, state: 'todo', attempt: 0, notes: null });
  return [...current, ...steps.filter(({ key }) => !type.steps.some((step) => step.key === key))];
}

function statusChange({ message, activity }: TaskDetail['events'][number], t: ReturnType<TaskUi['useT']>, type: ListedTaskType) {
  // The log stores status ids (the weekly report and the runner query them), so they are named only here.
  const name = (id = '') => {
    const status = taskStatus.safeParse(id).data;
    return status ? t(displayStatus({ status, type })) : id;
  };
  if (activity?.kind === 'created') return t('Task created ({status}).', { status: name(activity.to) });
  if (activity?.kind === 'status-changed') return t('Status changed from {from} to {to}.', { from: name(activity.from), to: name(activity.to) });
  if (activity) return;
  const created = /^Task created \((.+)\)\.$/u.exec(message);
  if (created) return t('Task created ({status}).', { status: name(created[1]) });
  const moved = /^Status changed from (.+) to (.+)\.$/u.exec(message);
  if (moved) return t('Status changed from {from} to {to}.', { from: name(moved[1]), to: name(moved[2]) });
}

function stepMessage(message: string, t: ReturnType<TaskUi['useT']>, type: ListedTaskType) {
  const step = /^Step (.+): (.+)\.$/u.exec(message);
  if (!step) return t(message);
  const label = type.steps.find(({ key }) => key === step[1])?.label ?? step[1] ?? '';
  const state = stepState.safeParse(step[2]).data;
  return t('Step {name}: {state}.', { name: t(label), state: state ? t(stepLabels[state]) : step[2] ?? '' });
}

function eventMessage(event: TaskDetail['events'][number], t: ReturnType<TaskUi['useT']>, type: ListedTaskType) {
  const { activity, message } = event;
  if (!activity) return legacyMessage(event, t, type);
  if (activity.kind === 'note') return message;
  if (activity.kind === 'draft-saved') return t('Draft saved: {kind}.', { kind: t(activity.draftKind) });
  if (activity.kind === 'step-changed') {
    const label = type.steps.find(({ key }) => key === activity.step)?.label ?? activity.step;
    return t('Step {name}: {state}.', { name: t(label), state: t(stepLabels[activity.state]) });
  }
  return legacyMessage(event, t, type);
}

function legacyMessage(event: TaskDetail['events'][number], t: ReturnType<TaskUi['useT']>, type: ListedTaskType) {
  const { message } = event;
  const draft = /^Draft (saved|edited): (.+)\.$/u.exec(message);
  if (draft) return t(draft[1] === 'saved' ? 'Draft saved: {kind}.' : 'Draft edited: {kind}.', { kind: t(draft[2] ?? '') });
  return statusChange(event, t, type) ?? stepMessage(message, t, type);
}

function TaskWork({ ui, detail, type }: Omit<DetailPorts, 'bridge'> & { ui: TaskUi }) {
  const { TaskArtifactContent, useFormats, usePluginText, useTaskAction } = ui;
  const { t } = useFormats();
  const typeText = usePluginText(type.i18n);
  const { task, artifacts } = detail;
  const runnerState = detail.execution?.attempt?.state;
  const locked = runnerState === 'running' || runnerState === 'waiting';
  const canApprove = !runnerState || ['ready', 'done', 'skipped'].includes(runnerState);
  const steps = visibleSteps({ steps: detail.steps, type });
  const { busy, error, run } = useTaskAction();
  const onChange: UpdateStep = ({ step, state }) => run({ work: async () => {
    await ui.invoke('task.setStep', { id: task.id, key: step.key, state, notes: step.notes });
  } });
  return <div className="difm-task-activity">
    {error && <p role="alert">{t(error)}</p>}
    {!!steps.length && <section><h3>{t('Steps')}</h3><ol>
      {steps.map((step) => <StepRow ui={ui} key={step.key} step={step} type={type} busy={busy || locked} onChange={onChange} />)}
    </ol></section>}
    {!!artifacts.length && <section><h3>{t('Artifacts')}</h3>{artifacts.map((artifact) => <details key={artifact.id}>
      <summary>{typeText(artifact.kind)} · {artifact.state === 'approved' ? t('Approved') : t('Draft')}</summary>
      <TaskArtifactContent artifact={artifact} />
      {artifact.fileRef && <p className="difm-task-prose">{artifact.fileRef}</p>}
      {artifact.state === 'draft' && canApprove && <button type="button" className="difm-button" disabled={busy}
        onClick={() => run({ work: () => ui.invoke('task.approveDraft', { id: artifact.id }) })}>{t('Approve draft')}</button>}
    </details>)}</section>}
  </div>;
}

function TaskLog({ ui, detail, type }: Omit<DetailPorts, 'bridge'> & { ui: TaskUi }) {
  const { useFormats, usePluginText } = ui;
  const { t, date } = useFormats();
  const typeText = usePluginText(type.i18n);
  const { events } = detail;
  if (!events.length) return null;
  return <div className="difm-task-activity difm-task-log">
    <section><h3>{t('Activity')}</h3><ul>{events.map((event) => <li key={event.id}>
      <small><time dateTime={event.at}>{date(new Date(event.at), { dateStyle: 'medium', timeStyle: 'short' })}</time> · {event.actor === 'user' ? t('You') : t('Assistant')}</small>
      <p>{eventMessage(event, typeText, type)}</p>{event.evidence && <p className="difm-task-prose">{event.evidence}</p>}
    </li>)}</ul></section>
  </div>;
}

/** Long-form fields (notes, quoted sources) read as body text; short ones sit with the other details. */
function TaskNotes({ ui, task, type, locked, onWrite }: { ui: TaskUi; task: Task; type: ListedTaskType; locked: boolean; onWrite: (field: string) => void }) {
  const { TaskFieldValue, usePluginText } = ui;
  const t = usePluginText(type.i18n);
  const long = type.fields.filter(({ multiline }) => multiline);
  const filled = long.filter(({ key }) => task.fields[key]);
  if (!filled.length && long[0]) return <AddNotes ui={ui} label={t(long[0].label)} disabled={locked} onClick={() => onWrite(long[0]!.key)} />;
  return <>{filled.map(({ key, label }) => <section key={key} className="difm-task-notes">
    <h3>{t(label)}</h3><div className="difm-task-prose"><TaskFieldValue field={key} value={task.fields[key]!} /></div>
  </section>)}</>;
}

/** The empty place where notes go, so a new task reads as waiting for them and not as a hole. */
function AddNotes({ ui, label, disabled, onClick }: { ui: TaskUi; label: string; disabled: boolean; onClick: () => void }) {
  const { Glyph, useT } = ui;
  const t = useT();
  return <button type="button" className="difm-task-add-notes" disabled={disabled} onClick={onClick}>
    <Glyph name="add-line" size={16} />{`${t('Add')} ${label.toLocaleLowerCase()}`}
  </button>;
}

/** The plain to-do is what a task is unless it says otherwise, so only another type is worth naming. */
const plainTaskType = 'to-do';

function TaskMetadata({ ui, task, type, source }: { task: Task; type: ListedTaskType; source?: EventTaskSource } & { ui: TaskUi }) {
  const { TaskFieldValue, usePluginText } = ui;
  const t = usePluginText(type.i18n);
  return <dl className="difm-task-metadata">
    {task.typeId !== plainTaskType && <div><dt>{t('Type')}</dt><dd>{t(type.name)}</dd></div>}
    {type.fields.map(({ key, label, multiline }) => !multiline && task.fields[key] && <div key={key}><dt>{t(label)}</dt><dd><TaskFieldValue field={key} value={task.fields[key]} /></dd></div>)}
    {task.sourceUrl && <div><dt>{t('Source URL')}</dt><dd>{task.sourceUrl}</dd></div>}
    {task.reason && <div><dt>{t(source ? eventLinkTaskCopy.details : 'Reason')}</dt><dd>{task.reason}</dd></div>}
    {source && <div><dt>{t(eventLinkTaskCopy.source)}</dt><dd>{source.linkName}</dd></div>}
    {!!source?.labels.length && <div><dt>{t(eventLinkTaskCopy.labels)}</dt><dd>{source.labels.join(', ')}</dd></div>}
    {task.evidence && <div><dt>{t('Confirmation')}</dt><dd>{task.evidence}</dd></div>}
  </dl>;
}

const trashLockedMessage = 'Wait for this task run to finish before moving the task to Trash.';
const taskRemovalCatalog = {
  es: { [trashLockedMessage]: 'Espera a que termine la ejecución de esta tarea antes de moverla a la papelera.' },
};

function TaskRemoval({ ui, detail, onClose }: { detail: TaskDetail; onClose: () => void } & { ui: TaskUi }) {
  const { ConfirmDialog, IconButton, usePluginText, useTaskAction } = ui;
  const t = usePluginText(taskRemovalCatalog);
  const removal = useTaskAction();
  const [confirming, setConfirming] = useState(false);
  const { id, title } = detail.task;
  const locked = ['running', 'waiting'].includes(detail.execution?.attempt?.state ?? '');
  if (locked && confirming) setConfirming(false);
  return <>
    <IconButton className="difm-icon-button" label={t('Move to Trash')} icon="delete-bin-line"
      disabled={removal.busy || locked} onClick={() => setConfirming(true)} />
    <ConfirmDialog open={confirming} title={t('Move “{title}” to Trash?', { title })}
      confirmLabel={t('Move to Trash')} cancelLabel={t('Cancel')} pending={removal.busy}
      onCancel={() => setConfirming(false)} onConfirm={() => {
        setConfirming(false);
        if (!locked) removal.run({ work: async () => { await ui.invoke('task.delete', { id }); onClose(); } });
      }} />
    {locked && <p role="status">{t(trashLockedMessage)}</p>}
    {removal.error && <p role="alert">{t(removal.error)}</p>}
  </>;
}

type BodyProps = { ui: TaskUi; detail: TaskDetail & { eventSource?: EventTaskSource }; type: ListedTaskType; bridge: TasksBridge; library?: TaskLibrary; chat?: InventoryBridge };

/** Run controls and facts in a side column, the work itself beside them; one column when narrow. */
function TaskBody({ ui, detail, type, bridge, library, chat, onWrite }: BodyProps & { onWrite: (field: string) => void }) {
  const { RecordBacklinks, TaskFiles } = ui;
  const { id } = detail.task;
  const running = detail.execution?.attempt?.state === 'running';
  // A wide card gives what the task is linked to a third column of its own.
  return <div className="difm-task-columns">
    <div className="difm-task-side">
      <div className="difm-task-facts">
        <TaskRunControls ui={ui} detail={detail} type={type} chat={chat} />
        <TaskMetadata ui={ui} task={detail.task} type={type} source={detail.eventSource} />
      </div>
      <div className="difm-task-info">
        <TaskDetailDependencies ui={ui} bridge={bridge} task={detail.task} locked={running} />
        {library && <TaskFiles library={library} taskId={id} />}
        <RecordBacklinks kind="task" id={id} />
      </div>
    </div>
    <div className="difm-task-main">
      <div className="difm-task-content">
        <TaskNotes ui={ui} task={detail.task} type={type} locked={running} onWrite={onWrite} />
        <TaskWork ui={ui} detail={detail} type={type} />
      </div>
      <TaskLog ui={ui} detail={detail} type={type} />
    </div>
  </div>;
}

/** Back, the title and the page's actions in one row. A status is named only once it has moved on from the start. */
function TaskHeader({ ui, detail, type, back, children }: { ui: TaskUi; detail: TaskDetail; type: ListedTaskType; back: ReactNode; children: ReactNode }) {
  const t = ui.usePluginText(type.i18n);
  const { title, status } = detail.task;
  return <header className="difm-task-bar">{back}
    <div className="difm-task-title"><h2>{title}</h2>
      {status !== 'new' && <span className="difm-task-status" data-status={status}>{t(displayStatus({ status, type }))}</span>}
    </div>
    <div className="difm-page-actions difm-task-bar-actions">{children}</div>
  </header>;
}

function TaskPage({ ui, detail, type, bridge, library, chat, back, onClose, useGoals }: BodyProps & { back: ReactNode; onClose: () => void; useGoals: typeof useGoalSlots }) {
  const { IconButton, agentControl, pageEntity, useT } = ui;
  const t = useT();
  // The field to open the editor at, or the whole task when empty.
  const [editing, setEditing] = useState<string>();
  const { id, title, updatedAt } = detail.task;
  const goal = useGoals({ ui, bridge, taskId: id });
  const running = detail.execution?.attempt?.state === 'running';
  return <section className="difm-card difm-task-section difm-task-detail" {...pageEntity({
    kind: 'task', id, title, revision: updatedAt,
  }, true)}>
    <TaskHeader ui={ui} detail={detail} type={type} back={back}>{goal.action}
      <IconButton className="difm-icon-button" label={t('Edit task')} {...agentControl('task-edit', t('Edit task'))} icon="edit-line" disabled={running} onClick={() => setEditing('')} />
      <TaskRemoval ui={ui} detail={detail} onClose={onClose} />
    </TaskHeader>
    {goal.panel}
    <TaskBody ui={ui} detail={detail} type={type} bridge={bridge} library={library} chat={chat} onWrite={setEditing} />
    {editing !== undefined && <TaskEditor ui={ui} bridge={bridge} task={detail.task} types={[type]} focusField={editing || undefined}
      onClose={() => setEditing(undefined)} onSave={() => setEditing(undefined)} />}
  </section>;
}

export function TaskDetails({ ui, id, bridge, types, onClose, library, chat }: { chat?: InventoryBridge; library?: TaskLibrary; id: string; bridge: TasksBridge; types: readonly ListedTaskType[]; onClose: () => void } & { ui: TaskUi }) {
  const { IconButton, useT, useTaskQuery } = ui;
  const t = useT();
  const read = useCallback(() => ui.invoke('task.get', { id }), [ui, id]);
  const { data: detail, error } = useTaskQuery({ bridge, read });
  const type = types.find((entry) => entry.id === detail?.task.typeId);
  const back = <IconButton className="difm-icon-button" label={t('Back to tasks')} icon="arrow-left-line" onClick={onClose} />;
  if (error) return <div>{back}<p role="alert">{t(error)}</p></div>;
  if (!detail || !type) return <div>{back}<p role="status">{t('Loading task…')}</p></div>;
  return <TaskPage key={id} ui={ui} detail={detail} type={type} bridge={bridge} library={library} chat={chat} back={back} onClose={onClose} useGoals={useGoalSlots} />;
}
