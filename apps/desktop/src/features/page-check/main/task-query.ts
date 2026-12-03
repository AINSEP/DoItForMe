import type { Task } from '../../../contracts/tasks.ts';
import { maxViewTableRows } from '../../../contracts/view-catalog.ts';
import { viewTaskQuery, type TaskQuery } from '../contracts/index.ts';

type TaskPorts = {
  list: (input: Omit<TaskQuery, 'timeZone'>, options?: { timeZone?: string; visible?: (task: Task) => boolean }) => Task[];
  types: {
    requireEnabled: (input: { id: string }) => unknown;
    list: () => { id: string; enabled: boolean }[];
  };
};

export function bindTaskQuery(tasks: TaskPorts) {
  return ({ timeZone, ...input }: TaskQuery, caller: { actor: 'user' | 'agent'; timeZone?: string }) => {
    const zone = timeZone ?? caller.timeZone;
    if (caller.actor === 'user') return tasks.list(input, { timeZone: zone });
    if (input.typeId) tasks.types.requireEnabled({ id: input.typeId });
    const enabled = new Set(tasks.types.list().filter(({ enabled }) => enabled).map(({ id }) => id));
    return tasks.list(input, { timeZone: zone, visible: ({ typeId }) => enabled.has(typeId) });
  };
}

function taskColumn(task: Task, field: 'title' | 'due-date' | 'status' | 'priority' | 'typeId') {
  return field === 'due-date' || field === 'priority' ? task.fields[field] ?? null : task[field];
}

export function bindViewTaskQuery(queryTasks: ReturnType<typeof bindTaskQuery>) {
  return (args: unknown, timeZone?: string) => {
    const { format, fields = ['title', 'due-date'], limit, offset, ...input } = viewTaskQuery.parse(args);
    const caller = { actor: 'agent' as const, timeZone };
    if (!format) return queryTasks({ ...input, limit, offset }, caller);
    const tasks = queryTasks(input, caller);
    const start = offset ?? 0;
    const end = start + (limit ?? maxViewTableRows);
    return {
      rows: tasks.slice(start, end).map((task) => fields.map((field) => taskColumn(task, field))),
      total: tasks.length, more: end < tasks.length,
    };
  };
}
