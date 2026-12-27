import { PopoverItem } from '@jini-ai/ui';
import { useDismissOnOutsideOrEscape } from '@jini-ai/ui/browser';
import { maxTaskDependencies, todoTypeId, type Task, type TaskDependency, type TasksBridge } from '@difm/contracts';
import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { taskDependencyCopy as copy } from '../../core/tasks-i18n.ts';
import type { TaskUi } from '../ui.ts';

import { QueuePagination } from './Pagination.tsx';

const pageSize = 20;
function matchingTitles(tasks: readonly Task[]) {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { title } of tasks) {
    if (seen.has(title)) duplicates.add(title);
    seen.add(title);
  }
  return duplicates;
}

function dependencyHint(task: Task, duplicate: boolean, t: ReturnType<TaskUi['useT']>) {
  const type = task.typeId === todoTypeId ? t('To-do') : task.typeId;
  return duplicate ? type + ' · ' + task.id.slice(0, 8) : type;
}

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
  const [offset, setOffset] = useState(0);
  const excludeIds = useMemo(() => [...(taskId ? [taskId] : []), ...value.map(({ id }) => id)], [taskId, value]);
  const read = useCallback(() => bridge.list({ query: query.trim(), excludeIds, limit: pageSize + 1, offset, sort: 'title' }),
    [bridge, excludeIds, offset, query]);
  const { data, error, retry } = useTaskQuery({ bridge, read });
  const matches = data?.slice(0, pageSize);
  const duplicates = matchingTitles(matches ?? []);
  const focusSearch = useCallback((input: HTMLInputElement | null) => { input?.focus(); }, []);
  return <div id={id} className="difm-task-dependency-picker">
    <input ref={focusSearch} type="search" aria-label={t(copy.search)} placeholder={t(copy.search)} maxLength={120}
      value={query} onChange={(event) => { setQuery(event.target.value); setOffset(0); }}
      onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
    {error && <><p role="alert">{t(copy.loadError)}</p><button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></>}
    {matches?.length === 0 && <p role="status">{t(copy.noMatches)}</p>}
    {!!matches?.length && <div className="difm-task-dependency-options">
      {matches.map((task) => <PopoverItem key={task.id} label={task.title} hint={dependencyHint(task, duplicates.has(task.title), t)} title={task.title}
        onClick={() => onPick(task)} />)}
    </div>}
    <QueuePagination ui={ui} label={t(copy.pickerPage, { page: String(offset / pageSize + 1) })}
      previous={offset > 0} next={(data?.length ?? 0) > pageSize}
      onPrevious={() => setOffset(offset - pageSize)} onNext={() => setOffset(offset + pageSize)} />
  </div>;
}

export function TaskDependencies({ ui, bridge, taskId, value, onChange, disabled, useDismissHook = useDismissOnOutsideOrEscape }: FieldProps & {
  useDismissHook?: typeof useDismissOnOutsideOrEscape;
}) {
  const { IconButton, useT } = ui;
  const t = useT();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const pickerId = useId();
  const labelId = useId();
  const atLimit = value.length >= maxTaskDependencies;
  const showPicker = open && !disabled && !atLimit;
  const closePicker = () => { setOpen(false); trigger.current?.focus(); };
  useDismissHook({ onDismiss: closePicker }, { enabled: showPicker, containerRef: container });
  const add = ({ id, title, status }: Task) => {
    closePicker();
    onChange([...value, { id, title, status }]);
  };
  return <div className="difm-task-dependencies difm-task-wide" role="group" aria-labelledby={labelId} ref={container}
    onKeyDown={(event) => {
      // The shared listener dismisses the picker. Escape here should not cancel the enclosing editor.
      if (showPicker && event.key === 'Escape' && !event.nativeEvent.isComposing) event.preventDefault();
    }}>
    <div className="difm-task-dependency-row">
      <span id={labelId}>{t(copy.label)}</span>
      <IconButton ref={trigger} label={t(atLimit ? copy.atLimit : copy.add)} icon="add-line" aria-expanded={showPicker}
        aria-controls={showPicker ? pickerId : undefined} disabled={disabled || atLimit} onClick={() => setOpen(!open)} />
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
