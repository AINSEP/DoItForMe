import { inboxStatuses, statusLabels, taskStatuses, type ListedTaskType, type Task, type TaskStatus } from '../../../contracts/tasks.ts';
import { Glyph } from '../../components/ShellChrome.tsx';
import { EmptyState } from '../PageLayout.tsx';

export function displayStatus({ status, type }: { status: TaskStatus; type?: ListedTaskType | undefined }) {
  return type?.statuses[status] ?? statusLabels[status];
}

type Controls = {
  types: readonly ListedTaskType[]; currentType: ListedTaskType | undefined; inbox: boolean;
  typeId: string; status: string; board: boolean;
  onType: (type: string) => void; onStatus: (status: string) => void; onBoard: (board: boolean) => void;
};

export function TaskControls({ types, currentType, inbox, typeId, status, board, onType, onStatus, onBoard }: Controls) {
  return <div className="difm-task-controls">
    {!currentType && <label>Type<select value={typeId} onChange={(event) => onType(event.target.value)}>
      <option value="">All types</option>
      {types.map((type) => <option key={type.id} value={type.id}>{type.plural}</option>)}
    </select></label>}
    <label>Status<select value={status} onChange={(event) => onStatus(event.target.value)}>
      <option value="">All statuses</option>
      {(inbox ? inboxStatuses : taskStatuses).map((status) => <option key={status} value={status}>
        {displayStatus({ status, type: currentType ?? types.find(({ id }) => id === typeId) })}
      </option>)}
    </select></label>
    {!inbox && <div className="difm-task-view" role="group" aria-label="Task view">
      <button type="button" className="difm-button" aria-pressed={!board} onClick={() => onBoard(false)}><Glyph name="list-unordered" /> List</button>
      <button type="button" className="difm-button" aria-pressed={board} onClick={() => onBoard(true)}><Glyph name="layout-column-line" /> Board</button>
    </div>}
  </div>;
}

type TablePorts = { rows: readonly Task[]; types: ReadonlyMap<string, ListedTaskType>; onSelect: (id: string) => void };

function TaskName({ task, onSelect }: { task: Task; onSelect: TablePorts['onSelect'] }) {
  return <button type="button" className="difm-task-name" onClick={() => onSelect(task.id)}>{task.title}</button>;
}

function TaskLabel({ task, type }: { task: Task; type: ListedTaskType | undefined }) {
  return <span className="difm-task-status" data-status={task.status}>{displayStatus({ status: task.status, type })}</span>;
}

function TaskTable({ rows, types, onSelect }: TablePorts) {
  return <div className="difm-card difm-task-table"><table>
    <thead><tr><th scope="col">Task</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Updated</th></tr></thead>
    <tbody>{rows.map((task) => {
      const type = types.get(task.typeId);
      return <tr key={task.id}>
        <td><TaskName task={task} onSelect={onSelect} /></td>
        <td>{type?.name ?? task.typeId}</td>
        <td><TaskLabel task={task} type={type} /></td>
        <td><time dateTime={task.updatedAt}>{new Date(task.updatedAt).toLocaleDateString()}</time></td>
      </tr>;
    })}</tbody>
  </table></div>;
}

function BoardColumns({ rows, types, onSelect, statuses, type }: TablePorts & { statuses: readonly TaskStatus[]; type: ListedTaskType | undefined }) {
  return <div className="difm-task-board" role="region" aria-label="Task board" tabIndex={0}>
    {statuses.map((status) => {
      const tasks = rows.filter((task) => task.status === status);
      return <section className="difm-task-column" key={status}>
        <h2>{displayStatus({ status, type })} <span>{tasks.length}</span></h2>
        <ul>{tasks.map((task) => <li className="difm-card" key={task.id}>
          <TaskName task={task} onSelect={onSelect} />
          <small>{types.get(task.typeId)?.name ?? task.typeId}</small>
        </li>)}</ul>
      </section>;
    })}
  </div>;
}

export function TaskResults({ rows, types, board, inbox, status, type, onSelect }: {
  rows: readonly Task[]; types: readonly ListedTaskType[]; board: boolean; inbox: boolean; status: string;
  type: ListedTaskType | undefined; onSelect: (id: string) => void;
}) {
  const indexed = new Map(types.map((type) => [type.id, type]));
  if (!rows.length) return <div className="difm-card">
    <EmptyState title={inbox ? 'No tasks waiting for you' : 'No tasks match this view'} />
  </div>;
  const ports = { rows, types: indexed, onSelect };
  if (board) return <BoardColumns {...ports} type={type} statuses={taskStatuses.filter((key) => !status || key === status)} />;
  return <TaskTable {...ports} />;
}
