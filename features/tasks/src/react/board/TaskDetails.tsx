import type { EventTaskSource } from '../../core/event-links/types.ts';
import { eventLinkTaskCopy } from '../../core/tasks-i18n.ts';
import type { TaskUi } from '../ui.ts';
import type { InventoryBridge } from '../ui.ts';
import { useCallback, useState } from 'react';
import { stepState, type ListedTaskType, type Task, type TaskDetail, type TaskStep, type TasksBridge } from '@difm/contracts';
import { TaskRunControls } from './TaskRunControls.tsx';
import { displayStatus } from './TaskBoard.tsx';
import { TaskDetailDependencies } from './TaskDependencies.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { GoalStatus } from '../goals/GoalStatus.tsx';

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

function eventMessage(message: string, t: ReturnType<TaskUi['useT']>, type: ListedTaskType) {
  const draft = /^Draft (saved|edited): (.+)\.$/u.exec(message);
  if (draft) return t(draft[1] === 'saved' ? 'Draft saved: {kind}.' : 'Draft edited: {kind}.', { kind: t(draft[2] ?? '') });
  const step = /^Step (.+): (.+)\.$/u.exec(message);
  if (!step) return t(message);
  const label = type.steps.find(({ key }) => key === step[1])?.label ?? step[1] ?? '';
  const state = stepState.safeParse(step[2]).data;
  return t('Step {name}: {state}.', { name: t(label), state: state ? t(stepLabels[state]) : step[2] ?? '' });
}

function TaskActivity({ ui, detail, type, bridge }: DetailPorts & { ui: TaskUi }) {
  const { TaskArtifactContent, useFormats, usePluginText, useTaskAction } = ui;
  const { t, date } = useFormats();
  const typeText = usePluginText(type.i18n);
  const { task, artifacts, events } = detail;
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
    {!!events.length && <section><h3>{t('Activity')}</h3><ul>{events.map((event) => <li key={event.id}>
      <small><time dateTime={event.at}>{date(new Date(event.at), { dateStyle: 'medium', timeStyle: 'short' })}</time> · {event.actor === 'user' ? t('You') : t('Assistant')}</small>
      <p>{eventMessage(event.message, typeText, type)}</p>{event.evidence && <p className="difm-task-prose">{event.evidence}</p>}
    </li>)}</ul></section>}
  </div>;
}

function TaskMetadata({ ui, task, type, source }: { task: Task; type: ListedTaskType; source?: EventTaskSource } & { ui: TaskUi }) {
  const { TaskFieldValue, usePluginText } = ui;
  const t = usePluginText(type.i18n);
  return <dl className="difm-task-metadata">
    {type.fields.map(({ key, label }) => task.fields[key] && <div key={key}><dt>{t(label)}</dt><dd><TaskFieldValue field={key} value={task.fields[key]} /></dd></div>)}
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
    <IconButton className="difm-button" label={t('Move to Trash')} icon="delete-bin-line"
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

export function TaskDetails({ ui, id, bridge, types, onClose, library, chat }: { chat?: InventoryBridge; library?: TaskLibrary; id: string; bridge: TasksBridge; types: readonly ListedTaskType[]; onClose: () => void } & { ui: TaskUi }) {
  const { IconButton, RecordBacklinks, TaskFiles, agentControl, pageEntity, usePluginText, useT, useTaskQuery } = ui;
  const t = useT();
  const read = useCallback(() => ui.invoke('task.get', { id }), [ui, id]);
  const { data: detail, error } = useTaskQuery({ bridge, read });
  const [editing, setEditing] = useState(false);
  const type = types.find((entry) => entry.id === detail?.task.typeId);
  const typeText = usePluginText(type?.i18n);
  const back = <IconButton className="difm-button" label={t('Back to tasks')} icon="arrow-left-line" onClick={onClose} />;
  if (error) return <div>{back}<p role="alert">{t(error)}</p></div>;
  if (!detail || !type) return <div>{back}<p role="status">{t('Loading task…')}</p></div>;
  const running = detail.execution?.attempt?.state === 'running';
  return <section className="difm-card difm-task-section" {...pageEntity({
    kind: 'task', id, title: detail.task.title, revision: detail.task.updatedAt,
  }, true)}>
    <div className="difm-page-actions">{back}<IconButton className="difm-button" label={t('Edit task')} {...agentControl('task-edit', t('Edit task'))} icon="edit-line" disabled={running} onClick={() => setEditing(true)} />
      <TaskRemoval ui={ui} detail={detail} onClose={onClose} />
    </div>
    <div><p className="difm-task-type">{typeText(type.name)}</p><h2>{detail.task.title}</h2>
      <span className="difm-task-status" data-status={detail.task.status}>{typeText(displayStatus({ status: detail.task.status, type }))}</span>
    </div>
    <TaskDetailDependencies ui={ui} bridge={bridge} task={detail.task} locked={running} />
    <TaskMetadata ui={ui} task={detail.task} type={type} source={detail.eventSource} />
    <RecordBacklinks kind="task" id={detail.task.id} />
    {library && <TaskFiles library={library} taskId={id} />}
    <GoalStatus ui={ui} bridge={bridge} taskId={id} />
    <TaskRunControls ui={ui} detail={detail} type={type} chat={chat} />
    <TaskActivity ui={ui} detail={detail} type={type} bridge={bridge} />
    {editing && <TaskEditor ui={ui} bridge={bridge} task={detail.task} types={[type]} onClose={() => setEditing(false)} onSave={() => setEditing(false)} />}
  </section>;
}
