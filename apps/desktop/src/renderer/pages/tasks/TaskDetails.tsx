import { useCallback, useState } from 'react';
import { stepState, type ListedTaskType, type Task, type TaskDetail, type TaskStep, type TasksBridge } from '../../../contracts/tasks.ts';
import { Glyph } from '../../components/ShellChrome.tsx';
import { TaskRunControls } from '../task-runner/TaskRunControls.tsx';
import { displayStatus } from './TaskBoard.tsx';
import { RecordBacklinks, TaskArtifactContent, TaskFieldValue } from '../notes/task-links.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { TaskFiles } from '../library/TaskFiles.tsx';
import type { LibrarySurface } from '../library/library-state.ts';
import { useTaskAction, useTaskQuery } from './task-query.ts';

type DetailPorts = { detail: TaskDetail; type: ListedTaskType; bridge: TasksBridge };
type UpdateStep = (input: { step: TaskStep; state: TaskStep['state'] }) => void;
const stepLabels: Record<TaskStep['state'], string> = {
  todo: 'To do', doing: 'In progress', 'waiting-on-you': 'Waiting on you', done: 'Done', failed: 'Failed',
};

function StepRow({ step, type, onChange, busy }: { step: TaskStep; type: ListedTaskType; onChange: UpdateStep; busy: boolean }) {
  const definition = type.steps.find(({ key }) => key === step.key);
  return <li className="difm-task-step">
    <span>{definition?.label ?? step.key}{step.notes && <small>{step.notes}</small>}</span>
    {definition ? <select aria-label={definition.label} value={step.state} disabled={busy}
      onChange={(event) => onChange({ step, state: stepState.parse(event.target.value) })}>
      {stepState.options.map((state) => <option key={state} value={state}>{stepLabels[state]}</option>)}
    </select> : <span>{stepLabels[step.state]}</span>}
  </li>;
}

function visibleSteps({ steps, type }: { steps: TaskStep[]; type: ListedTaskType }): TaskStep[] {
  const stored = new Map(steps.map((step) => [step.key, step]));
  const current = type.steps.map(({ key }): TaskStep => stored.get(key) ?? { key, state: 'todo', attempt: 0, notes: null });
  return [...current, ...steps.filter(({ key }) => !type.steps.some((step) => step.key === key))];
}

function TaskActivity({ detail, type, bridge }: DetailPorts) {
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
    {error && <p role="alert">{error}</p>}
    {!!steps.length && <section><h3>Steps</h3><ol>
      {steps.map((step) => <StepRow key={step.key} step={step} type={type} busy={busy || locked} onChange={onChange} />)}
    </ol></section>}
    {!!artifacts.length && <section><h3>Artifacts</h3>{artifacts.map((artifact) => <details key={artifact.id}>
      <summary>{artifact.kind} · {artifact.state === 'approved' ? 'Approved' : 'Draft'}</summary>
      <TaskArtifactContent artifact={artifact} />
      {artifact.fileRef && <p className="difm-task-prose">{artifact.fileRef}</p>}
      {artifact.state === 'draft' && canApprove && <button type="button" className="difm-button" disabled={busy}
        onClick={() => run({ work: () => bridge.approve({ id: artifact.id }) })}>Approve draft</button>}
    </details>)}</section>}
    {!!events.length && <section><h3>Activity</h3><ul>{events.map((event) => <li key={event.id}>
      <small><time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time> · {event.actor === 'user' ? 'You' : 'Assistant'}</small>
      <p>{event.message}</p>{event.evidence && <p className="difm-task-prose">{event.evidence}</p>}
    </li>)}</ul></section>}
  </div>;
}

function TaskMetadata({ task, type }: { task: Task; type: ListedTaskType }) {
  return <dl className="difm-task-metadata">
    {type.fields.map(({ key, label }) => task.fields[key] && <div key={key}><dt>{label}</dt><dd><TaskFieldValue field={key} value={task.fields[key]} /></dd></div>)}
    {task.sourceUrl && <div><dt>Source URL</dt><dd>{task.sourceUrl}</dd></div>}
    {task.reason && <div><dt>Reason</dt><dd>{task.reason}</dd></div>}
    {task.evidence && <div><dt>Confirmation</dt><dd>{task.evidence}</dd></div>}
  </dl>;
}

function TaskRemoval({ bridge, detail, onClose }: { bridge: TasksBridge; detail: TaskDetail; onClose: () => void }) {
  const removal = useTaskAction();
  const remove = bridge.remove;
  if (!remove) return null;
  const { id, title } = detail.task;
  return <>
    <button type="button" className="difm-button"
      disabled={removal.busy || ['running', 'waiting'].includes(detail.execution?.attempt?.state ?? '')}
      onClick={() => {
        if (!window.confirm(`Move “${title}” to Trash?`)) return;
        removal.run({ work: async () => { await remove({ id }); onClose(); } });
      }}>Move to Trash</button>
    {removal.error && <p role="alert">{removal.error}</p>}
  </>;
}

export function TaskDetails({ id, bridge, types, onClose, library }: { library?: LibrarySurface; id: string; bridge: TasksBridge; types: readonly ListedTaskType[]; onClose: () => void }) {
  const read = useCallback(() => bridge.detail({ id }), [bridge, id]);
  const { data: detail, error } = useTaskQuery({ bridge, read });
  const [editing, setEditing] = useState(false);
  const type = types.find((entry) => entry.id === detail?.task.typeId);
  const back = <button type="button" className="difm-button" onClick={onClose}><Glyph name="arrow-left-line" /> Back to tasks</button>;
  if (error) return <div>{back}<p role="alert">{error}</p></div>;
  if (!detail || !type) return <div>{back}<p role="status">Loading task…</p></div>;
  if (editing) return <TaskEditor bridge={bridge} task={detail.task} types={[type]} onClose={() => setEditing(false)} onSave={() => setEditing(false)} />;
  return <section className="difm-card difm-task-section">
    <div className="difm-page-actions">{back}<button type="button" className="difm-button" disabled={detail.execution?.attempt?.state === 'running'} onClick={() => setEditing(true)}>Edit task</button>
      <TaskRemoval bridge={bridge} detail={detail} onClose={onClose} />
    </div>
    <div><p className="difm-task-type">{type.name}</p><h2>{detail.task.title}</h2>
      <span className="difm-task-status" data-status={detail.task.status}>{displayStatus({ status: detail.task.status, type })}</span>
    </div>
    <TaskMetadata task={detail.task} type={type} />
    <RecordBacklinks kind="task" id={detail.task.id} />
    {library && <TaskFiles {...library} taskId={id} />}
    <TaskRunControls detail={detail} type={type} bridge={bridge} />
    <TaskActivity detail={detail} type={type} bridge={bridge} />
  </section>;
}
