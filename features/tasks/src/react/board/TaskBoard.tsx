import type { TaskUi } from '../ui.ts';
import { useState } from 'react';
import { taskReadiness } from '../../core/readiness.ts';
import { taskDependencyCopy } from '../../core/tasks-i18n.ts';
import { QueuePagination } from './Pagination.tsx';
import { inboxStatuses, statusLabels, taskStatus, taskStatuses, todoTypeId, type ListedTaskType, type Task, type TaskStatus } from '@difm/contracts';

export function displayStatus({ status, type }: { status: TaskStatus; type?: ListedTaskType | undefined }) {
  return type?.statuses[status] ?? statusLabels[status];
}

type Controls = {
  types: readonly ListedTaskType[]; currentType: ListedTaskType | undefined; inbox: boolean;
  typeId: string; status: string; board: boolean;
  onType: (type: string) => void; onStatus: (status: TaskStatus | undefined) => void; onBoard: (board: boolean) => void;
};

export function TaskControls({ ui, types, currentType, inbox, typeId, status, board, onType, onStatus, onBoard }: Controls & { ui: TaskUi }) {
  const { Glyph, pluginTranslator, useI18n } = ui;
  const i18n = useI18n();
  const { t } = i18n;
  const selectedType = currentType ?? types.find(({ id }) => id === typeId);
  return <div className="difm-task-controls">
    {!currentType && <label>{t('Type')}<select value={typeId} onChange={(event) => onType(event.target.value)}>
      <option value="">{t('All types')}</option>
      {types.map((type) => <option key={type.id} value={type.id}>{pluginTranslator(type.i18n, i18n)(type.plural)}</option>)}
    </select></label>}
    <label>{t('Status')}<select value={status} onChange={(event) => onStatus(taskStatus.safeParse(event.target.value).data)}>
      <option value="">{t('All statuses')}</option>
      {(inbox ? inboxStatuses : taskStatuses).map((status) => <option key={status} value={status}>
        {pluginTranslator(selectedType?.i18n, i18n)(displayStatus({ status, type: selectedType }))}
      </option>)}
    </select></label>
    {!inbox && <div className="difm-task-view" role="group" aria-label={t('Task view')}>
      <button type="button" className="difm-button" aria-pressed={!board} onClick={() => onBoard(false)}><Glyph name="list-unordered" /> {' '}{t('List')}</button>
      <button type="button" className="difm-button" aria-pressed={board} onClick={() => onBoard(true)}><Glyph name="layout-column-line" /> {' '}{t('Board')}</button>
    </div>}
  </div>;
}

function typeName(type: ListedTaskType | undefined, fallback: string, i18n: Pick<ReturnType<TaskUi['useI18n']>, 'locale' | 't'>, ui: TaskUi) {
  const { pluginTranslator } = ui;
  return type ? pluginTranslator(type.i18n, i18n)(type.name) : fallback;
}

type TablePorts = { rows: readonly Task[]; types: ReadonlyMap<string, ListedTaskType>; onSelect: (id: string) => void };

function TaskName({ task, onSelect }: { task: Task; onSelect: TablePorts['onSelect'] }) {
  return <button type="button" className="difm-task-name" title={task.title} onClick={() => onSelect(task.id)}>{task.title}</button>;
}

function BoardTaskName({ ui, task, onSelect }: { ui: TaskUi; task: Task; onSelect: TablePorts['onSelect'] }) {
  const { Glyph, useT } = ui;
  const t = useT();
  if (taskReadiness(task).ready) return <TaskName task={task} onSelect={onSelect} />;
  const waiting = t(taskDependencyCopy.waiting);
  return <button type="button" className="difm-task-name jini-tooltip" data-tooltip={waiting}
    aria-label={task.title + ' · ' + waiting} onClick={() => onSelect(task.id)}>
    <span className="difm-task-waiting-icon" aria-hidden="true"><Glyph name="time-line" /></span>{task.title}
  </button>;
}

function TaskLabel({ ui, task, type }: { task: Task; type: ListedTaskType | undefined } & { ui: TaskUi }) {
  const { usePluginText } = ui;
  const t = usePluginText(type?.i18n);
  return <span className="difm-task-status" data-status={task.status}>{t(displayStatus({ status: task.status, type }))}</span>;
}

function TaskTable({ ui, rows, types, onSelect, showType, showPriority }: TablePorts & { showType: boolean; showPriority: boolean } & { ui: TaskUi }) {
  const { PriorityIndicator, pageEntity, useFormats } = ui;
  const { t, date, locale } = useFormats();
  return <div className="difm-card difm-task-table difm-task-table-dense difm-task-list"><table>
    <thead><tr><th scope="col">{t('Task')}</th>{showType && <th scope="col">{t('Type')}</th>}{showPriority && <th scope="col" className="difm-task-priority-column">{t('Priority')}</th>}<th scope="col">{t('Status')}</th><th scope="col">{t('Updated')}</th></tr></thead>
    <tbody>{rows.map((task) => {
      const type = types.get(task.typeId);
      return <tr key={task.id} {...pageEntity({ kind: 'task', id: task.id, title: task.title, revision: task.updatedAt })}>
        <td><BoardTaskName ui={ui} task={task} onSelect={onSelect} /></td>
        {showType && <td className="difm-task-type">{typeName(type, task.typeId, { t, locale }, ui)}</td>}
        {showPriority && <td>{task.typeId === todoTypeId && <PriorityIndicator value={task.fields.priority} />}</td>}
        <td><TaskLabel ui={ui} task={task} type={type} /></td>
        <td><time dateTime={task.updatedAt}>{date(new Date(task.updatedAt), { dateStyle: 'short' })}</time></td>
      </tr>;
    })}</tbody>
  </table></div>;
}

function BoardColumns({ ui, rows, types, onSelect, statuses, type }: TablePorts & { statuses: readonly TaskStatus[]; type: ListedTaskType | undefined } & { ui: TaskUi }) {
  const { pageEntity, pageTab, useFormats, usePluginText } = ui;
  const { t, number, locale } = useFormats();
  const typeText = usePluginText(type?.i18n);
  return <div className="difm-task-board" {...pageTab('board')} role="region" aria-label={t('Task board')} tabIndex={0}>
    {statuses.map((status) => {
      const tasks = rows.filter((task) => task.status === status);
      return <section className="difm-task-column" key={status}>
        <h2>{typeText(displayStatus({ status, type }))} <span>{number(tasks.length)}</span></h2>
        <ul>{tasks.map((task) => <li key={task.id} {...pageEntity({ kind: 'task', id: task.id, title: task.title, revision: task.updatedAt })}>
          <BoardTaskName ui={ui} task={task} onSelect={onSelect} />
          {!type && <small>{typeName(types.get(task.typeId), task.typeId, { t, locale }, ui)}</small>}
        </li>)}</ul>
      </section>;
    })}
  </div>;
}

export function TaskResults({ ui, rows, types, board, inbox, status, type, onSelect }: {
  rows: readonly Task[]; types: readonly ListedTaskType[]; board: boolean; inbox: boolean; status: string;
  type: ListedTaskType | undefined; onSelect: (id: string) => void;
} & { ui: TaskUi }) {
  const { EmptyState, useFormats, usePluginText } = ui;
  const { t, number } = useFormats();
  const typeText = usePluginText(type?.i18n);
  const [page, setPage] = useState(0);
  const indexed = new Map(types.map((type) => [type.id, type]));
  if (!rows.length) {
    const title = inbox ? t('No tasks waiting for you') : type && type.id !== todoTypeId
      ? t('No {items} match this view', { items: typeText(type.plural) }) : t('No tasks match this view');
    return <div className="difm-card"><EmptyState title={title} /></div>;
  }
  if (!board) return <TaskTable ui={ui} rows={rows} types={indexed} onSelect={onSelect} showType={!type} showPriority={!type || type.id === todoTypeId} />;
  const pageSize = 25;
  const current = Math.min(page, Math.ceil(rows.length / pageSize) - 1);
  const start = current * pageSize;
  const end = Math.min(start + pageSize, rows.length);
  const ports = { rows: rows.slice(start, end), types: indexed, onSelect };
  return <div>
    <QueuePagination ui={ui} label={t('{first}–{last} of {total}', { first: number(start + 1), last: number(end), total: number(rows.length) })}
      previous={current > 0} next={end < rows.length} onPrevious={() => setPage(current - 1)} onNext={() => setPage(current + 1)} />
    <BoardColumns ui={ui} {...ports} type={type} statuses={taskStatuses.filter((key) => !status || key === status)} />
  </div>;
}
