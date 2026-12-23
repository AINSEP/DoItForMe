import { PopoverItem } from '@jini-ai/ui';
import type { Task, TaskDependency, TasksBridge } from '@difm/contracts';
import { useCallback, useId, useRef, useState } from 'react';
import { taskDependencyCopy as copy } from '../../core/tasks-i18n.ts';
import type { TaskUi } from '../ui.ts';

type FieldProps = {
  ui: TaskUi;
  bridge: TasksBridge;
  taskId?: string | undefined;
  value: readonly TaskDependency[];
  onChange: (dependencies: TaskDependency[]) => void;
  disabled?: boolean | undefined;
};

function DependencyChip({ ui, dependency, disabled, remove }: {
  ui: TaskUi; dependency: TaskDependency; disabled?: boolean | undefined; remove: () => void;
}) {
  const { IconButton, linkHref, useT } = ui;
  const t = useT();
  const labelId = useId();
  const { id, title, status } = dependency;
  return <li className="difm-task-dependency-chip">
    {status === null
      ? <span id={labelId} className="jini-tooltip" data-tooltip={t(copy.unavailable)}>{title ?? t(copy.unavailable)}</span>
      : <a id={labelId} href={linkHref({ kind: 'task', id })}>{title}</a>}
    <IconButton label={t(copy.remove)} icon="close-line" aria-describedby={labelId} disabled={disabled} onClick={remove} />
  </li>;
}

function DependencyPicker({ ui, bridge, taskId, value, onPick, id }: Pick<FieldProps, 'ui' | 'bridge' | 'taskId' | 'value'> & {
  id: string; onPick: (task: Task) => void;
}) {
  const { useT, useTaskQuery } = ui;
  const t = useT();
  const [query, setQuery] = useState('');
  const read = useCallback(() => bridge.list({ query: query.trim(), limit: 100, sort: 'title' }), [bridge, query]);
  const { data, error } = useTaskQuery({ bridge, read });
  const excluded = new Set([taskId, ...value.map((dependency) => dependency.id)]);
  const matches = data?.filter((task) => !excluded.has(task.id));
  const focusSearch = useCallback((input: HTMLInputElement | null) => { input?.focus(); }, []);
  return <div id={id} className="difm-task-dependency-picker">
    <input ref={focusSearch} type="search" aria-label={t(copy.search)} placeholder={t(copy.search)} maxLength={120}
      value={query} onChange={(event) => setQuery(event.target.value)}
      onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
    {error && <p role="alert">{t(copy.loadError)}</p>}
    {matches?.length === 0 && <p role="status">{t(copy.noMatches)}</p>}
    {!!matches?.length && <div className="difm-task-dependency-options">
      {matches.map((task) => <PopoverItem key={task.id} label={task.title} onClick={() => onPick(task)} />)}
    </div>}
  </div>;
}

export function TaskDependencies({ ui, bridge, taskId, value, onChange, disabled }: FieldProps) {
  const { IconButton, useT } = ui;
  const t = useT();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pickerId = useId();
  const labelId = useId();
  const showPicker = open && !disabled;
  const add = ({ id, title, status }: Task) => {
    setOpen(false);
    trigger.current?.focus();
    onChange([...value, { id, title, status }]);
  };
  return <div className="difm-task-dependencies difm-task-wide" role="group" aria-labelledby={labelId}>
    <div className="difm-task-dependency-row">
      <span id={labelId}>{t(copy.label)}</span>
      <IconButton ref={trigger} label={t(copy.add)} icon="add-line" aria-expanded={showPicker}
        aria-controls={showPicker ? pickerId : undefined} disabled={disabled} onClick={() => setOpen(!open)} />
      {!!value.length && <ul>{value.map((dependency) => <DependencyChip key={dependency.id} {...{ ui, dependency, disabled }}
        remove={() => onChange(value.filter(({ id }) => id !== dependency.id))} />)}</ul>}
    </div>
    {showPicker && <DependencyPicker id={pickerId} {...{ ui, bridge, taskId, value }} onPick={add} />}
  </div>;
}

export function TaskDetailDependencies({ ui, bridge, task, locked }: { ui: TaskUi; bridge: TasksBridge; task: Task; locked: boolean }) {
  const { useT, useTaskAction } = ui;
  const t = useT();
  const action = useTaskAction();
  return <>
    <TaskDependencies ui={ui} bridge={bridge} taskId={task.id} value={task.waitsFor ?? []} disabled={locked || action.busy}
      onChange={(dependencies) => action.run({ work: async () => {
        await ui.invoke('task.update', { id: task.id, dependencyIds: dependencies.map(({ id }) => id) });
      } })} />
    {action.error && <p role="alert">{t(action.error)}</p>}
  </>;
}
