import { maxViewTableRows, viewTaskQuery, type Task, type TaskQuery } from '@difm/contracts';

type TaskPorts = {
  listPage: (input: Omit<TaskQuery, 'timeZone'>, options?: { timeZone?: string; visible?: (task: Task) => boolean; visibleTypes?: ReadonlySet<string> }) => { rows: Task[]; total: number };
  types: {
    requireEnabled: (input: { id: string }) => unknown;
    list: () => { id: string; enabled: boolean }[];
  };
};

export function bindTaskQuery(tasks: TaskPorts) {
  return ({ timeZone, ...input }: TaskQuery, caller: { actor: 'user' | 'agent'; timeZone?: string }) => {
    const zone = timeZone ?? caller.timeZone;
    if (caller.actor === 'user') return tasks.listPage(input, { timeZone: zone });
    if (input.typeId) tasks.types.requireEnabled({ id: input.typeId });
    const enabled = new Set(tasks.types.list().filter(({ enabled }) => enabled).map(({ id }) => id));
    return tasks.listPage(input, { timeZone: zone, visible: ({ typeId }) => enabled.has(typeId), visibleTypes: enabled });
  };
}

function taskColumn(task: Task, field: 'title' | 'due-date' | 'status' | 'priority' | 'typeId') {
  return field === 'due-date' || field === 'priority' ? task.fields[field] ?? null : task[field];
}

export function bindViewTaskQuery(queryTasks: ReturnType<typeof bindTaskQuery>) {
  return (args: unknown, timeZone?: string) => {
    const { format, fields = ['title', 'due-date'], limit, offset, ...input } = viewTaskQuery.parse(args);
    const caller = { actor: 'agent' as const, timeZone };
    const { rows, total } = queryTasks({ ...input, limit: limit ?? (format ? maxViewTableRows : undefined), offset }, caller);
    if (!format) return rows;
    return {
      rows: rows.map((task) => fields.map((field) => taskColumn(task, field))),
      total, more: (offset ?? 0) + rows.length < total,
    };
  };
}
