import { agentControl } from '../../page-publication.ts';
import type { ChatBridge } from '../../../contracts/bridge.ts';
import { pageEntity } from '../../../features/first-call/renderer/index.ts';
import { useFormats } from '../../i18n/index.ts';
import { usePluginText } from '../../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import { useCallback, useState } from 'react';
import { stepState, type ListedTaskType, type Task, type TaskDetail, type TaskStep, type TasksBridge } from '../../../contracts/tasks.ts';
import { IconButton } from '../../shared/IconButton.tsx';
import { TaskRunControls } from '../task-runner/TaskRunControls.tsx';
import { displayStatus } from './TaskBoard.tsx';
import { RecordBacklinks, TaskArtifactContent, TaskFieldValue } from '../../composition/notes-task-links.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { libraryViewActions } from '../../bridge.ts';
import { TaskFiles } from '@difm/library-media/react';
import { importMessage } from '../../shared/library-ui.ts';
import { openLibraryFile } from '../../../features/files/renderer/index.ts';
import type { LibrarySurface } from '../../shared/library-ui.ts';
import { useTaskAction, useTaskQuery } from '../../shared/task-query.ts';

type DetailPorts = { detail: TaskDetail; type: ListedTaskType; bridge: TasksBridge };
type UpdateStep = (input: { step: TaskStep; state: TaskStep['state'] }) => void;
const stepLabels: Record<TaskStep['state'], string> = {
  todo: 'To do', doing: 'In progress', 'waiting-on-you': 'Waiting on you', done: 'Done', failed: 'Failed',
};

function StepRow({ step, type, onChange, busy }: { step: TaskStep; type: ListedTaskType; onChange: UpdateStep; busy: boolean }) {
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

function eventMessage(message: string, t: ReturnType<typeof useT>, type: ListedTaskType) {
  const draft = /^Draft (saved|edited): (.+)\.$/u.exec(message);
  if (draft) return t(draft[1] === 'saved' ? 'Draft saved: {kind}.' : 'Draft edited: {kind}.', { kind: t(draft[2] ?? '') });
  const step = /^Step (.+): (.+)\.$/u.exec(message);
  if (!step) return t(message);
  const label = type.steps.find(({ key }) => key === step[1])?.label ?? step[1] ?? '';
  const state = stepState.safeParse(step[2]).data;
  return t('Step {name}: {state}.', { name: t(label), state: state ? t(stepLabels[state]) : step[2] ?? '' });
}

function TaskActivity({ detail, type, bridge }: DetailPorts) {
  const { t, date } = useFormats();
  const typeText = usePluginText(type.i18n);
  const { task, artifacts, events } = detail;
  const runnerState = detail.execution?.attempt?.state;
  const locked = runnerState === 'running' || runnerState === 'waiting';
  const canApprove = !runnerState || ['ready', 'done', 'skipped'].includes(runnerState);
  const steps = visibleSteps({ steps: detail.steps, type });
  const { busy, error, run } = useTaskAction();
  const onChange: UpdateStep = ({ step, state }) => run({ work: async () => {
    await bridge.step({ id: task.id, key: step.key, state, notes: step.notes });
  } });
  return <div className="difm-task-activity">
    {error && <p role="alert">{t(error)}</p>}
    {!!steps.length && <section><h3>{t('Steps')}</h3><ol>
      {steps.map((step) => <StepRow key={step.key} step={step} type={type} busy={busy || locked} onChange={onChange} />)}
    </ol></section>}
    {!!artifacts.length && <section><h3>{t('Artifacts')}</h3>{artifacts.map((artifact) => <details key={artifact.id}>
      <summary>{typeText(artifact.kind)} · {artifact.state === 'approved' ? t('Approved') : t('Draft')}</summary>
      <TaskArtifactContent artifact={artifact} />
      {artifact.fileRef && <p className="difm-task-prose">{artifact.fileRef}</p>}
      {artifact.state === 'draft' && canApprove && <button type="button" className="difm-button" disabled={busy}
        onClick={() => run({ work: () => bridge.approve({ id: artifact.id }) })}>{t('Approve draft')}</button>}
    </details>)}</section>}
    {!!events.length && <section><h3>{t('Activity')}</h3><ul>{events.map((event) => <li key={event.id}>
      <small><time dateTime={event.at}>{date(new Date(event.at), { dateStyle: 'medium', timeStyle: 'short' })}</time> · {event.actor === 'user' ? t('You') : t('Assistant')}</small>
      <p>{eventMessage(event.message, typeText, type)}</p>{event.evidence && <p className="difm-task-prose">{event.evidence}</p>}
    </li>)}</ul></section>}
  </div>;
}

function TaskMetadata({ task, type }: { task: Task; type: ListedTaskType }) {
  const t = usePluginText(type.i18n);
  return <dl className="difm-task-metadata">
    {type.fields.map(({ key, label }) => task.fields[key] && <div key={key}><dt>{t(label)}</dt><dd><TaskFieldValue field={key} value={task.fields[key]} /></dd></div>)}
    {task.sourceUrl && <div><dt>{t('Source URL')}</dt><dd>{task.sourceUrl}</dd></div>}
    {task.reason && <div><dt>{t('Reason')}</dt><dd>{task.reason}</dd></div>}
    {task.evidence && <div><dt>{t('Confirmation')}</dt><dd>{task.evidence}</dd></div>}
  </dl>;
}

function TaskRemoval({ bridge, detail, onClose }: { bridge: TasksBridge; detail: TaskDetail; onClose: () => void }) {
  const t = useT();
  const removal = useTaskAction();
  const remove = bridge.remove;
  if (!remove) return null;
  const { id, title } = detail.task;
  return <>
    <IconButton className="difm-button" label={t('Move to Trash')} icon="delete-bin-line"
      disabled={removal.busy || ['running', 'waiting'].includes(detail.execution?.attempt?.state ?? '')}
      onClick={() => {
        if (!window.confirm(t('Move “{title}” to Trash?', { title }))) return;
        removal.run({ work: async () => { await remove({ id }); onClose(); } });
      }} />
    {removal.error && <p role="alert">{t(removal.error)}</p>}
  </>;
}

export function TaskDetails({ id, bridge, types, onClose, library, chat }: { chat?: ChatBridge; library?: LibrarySurface; id: string; bridge: TasksBridge; types: readonly ListedTaskType[]; onClose: () => void }) {
  const t = useT();
  const read = useCallback(() => bridge.detail({ id }), [bridge, id]);
  const { data: detail, error } = useTaskQuery({ bridge, read });
  const [editing, setEditing] = useState(false);
  const type = types.find((entry) => entry.id === detail?.task.typeId);
  const typeText = usePluginText(type?.i18n);
  const back = <IconButton className="difm-button" label={t('Back to tasks')} icon="arrow-left-line" onClick={onClose} />;
  if (error) return <div>{back}<p role="alert">{t(error)}</p></div>;
  if (!detail || !type) return <div>{back}<p role="status">{t('Loading task…')}</p></div>;
  return <section className="difm-card difm-task-section" {...pageEntity({
    kind: 'task', id, title: detail.task.title, revision: detail.task.updatedAt,
  }, true)}>
    <div className="difm-page-actions">{back}<IconButton className="difm-button" label={t('Edit task')} {...agentControl('task-edit', t('Edit task'))} icon="edit-line" disabled={detail.execution?.attempt?.state === 'running'} onClick={() => setEditing(true)} />
      <TaskRemoval bridge={bridge} detail={detail} onClose={onClose} />
    </div>
    <div><p className="difm-task-type">{typeText(type.name)}</p><h2>{detail.task.title}</h2>
      <span className="difm-task-status" data-status={detail.task.status}>{typeText(displayStatus({ status: detail.task.status, type }))}</span>
    </div>
    <TaskMetadata task={detail.task} type={type} />
    <RecordBacklinks kind="task" id={detail.task.id} />
    {library && <TaskFiles library={library.library} actions={libraryViewActions(library.library)} taskId={id} openFile={openLibraryFile} importMessage={importMessage} />}
    <TaskRunControls detail={detail} type={type} bridge={bridge} chat={chat} />
    <TaskActivity detail={detail} type={type} bridge={bridge} />
    {editing && <TaskEditor bridge={bridge} task={detail.task} types={[type]} onClose={() => setEditing(false)} onSave={() => setEditing(false)} />}
  </section>;
}
