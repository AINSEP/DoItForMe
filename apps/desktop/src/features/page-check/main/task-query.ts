import { z } from 'zod';
import type { Task, taskListInput } from '../../../contracts/tasks.ts';
import { maxViewTableRows } from '../../../contracts/view-catalog.ts';
import { viewTaskQuery, type TaskQuery } from '../contracts/index.ts';

type TaskPorts = {
  list: (input: z.infer<typeof taskListInput>) => Task[];
  types: {
    requireEnabled: (input: { id: string }) => unknown;
    list: () => { id: string; enabled: boolean }[];
  };
};
const calendarDay = z.iso.date();
const closedStatuses = new Set<Task['status']>(['done', 'skipped', 'submitted']);
const dayLength = 86_400_000;

function dueDate(task: Task) {
  const date = calendarDay.safeParse(task.fields['due-date']);
  return date.success ? date.data : null;
}

function dateRange(due: NonNullable<TaskQuery['due']>, now: Date, timeZone?: string) {
  const format = new Intl.DateTimeFormat('en', { calendar: 'iso8601', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone });
  const parts = Object.fromEntries(format.formatToParts(now).map(({ type, value }) => [type, value]));
  const today = Date.parse(`${parts['year']}-${parts['month']}-${parts['day']}T00:00:00Z`);
  const monday = -((new Date(today).getUTCDay() + 6) % 7);
  const key = (offset: number) => new Date(today + offset * dayLength).toISOString().slice(0, 10);
  switch (due) {
    case 'overdue': return { before: key(0) };
    case 'today': return { from: key(0), before: key(1) };
    case 'tomorrow': return { from: key(1), before: key(2) };
    case 'this-week': return { from: key(monday), before: key(monday + 7) };
    case 'next-week': return { from: key(monday + 7), before: key(monday + 14) };
    case 'next-7-days': return { from: key(0), before: key(7) };
  }
}

export function bindTaskQuery(tasks: TaskPorts, now = () => new Date()) {
  return ({ typeId, status, inbox, due, sort, timeZone }: TaskQuery, caller: { actor: 'user' | 'agent'; timeZone?: string }) => {
    if (caller.actor === 'agent' && typeId) tasks.types.requireEnabled({ id: typeId });
    const enabled = caller.actor === 'agent' && !typeId
      ? new Set(tasks.types.list().filter(({ enabled }) => enabled).map(({ id }) => id)) : undefined;
    const rows = tasks.list({ typeId, status: status === 'open' ? undefined : status, inbox });
    const range = due && dateRange(due, now(), timeZone ?? caller.timeZone);
    const dated = rows.flatMap((task) => {
      if ((enabled && !enabled.has(task.typeId)) || (status === 'open' && closedStatuses.has(task.status))) return [];
      const date = dueDate(task);
      if (range && (!date || date >= range.before || (range.from && date < range.from))) return [];
      return [{ task, date }];
    });
    if (sort) dated.sort((left, right) => {
      if (!left.date) return right.date ? 1 : 0;
      if (!right.date) return -1;
      return sort === 'due-asc' ? left.date.localeCompare(right.date) : right.date.localeCompare(left.date);
    });
    return dated.map(({ task }) => task);
  };
}

function taskColumn(task: Task, field: 'title' | 'due-date' | 'status' | 'typeId') {
  return field === 'due-date' ? dueDate(task) : task[field];
}

export function bindViewTaskQuery(queryTasks: ReturnType<typeof bindTaskQuery>) {
  return (args: unknown, timeZone?: string) => {
    const { format, fields = ['title', 'due-date', 'status'], limit = maxViewTableRows, offset = 0, ...input } = viewTaskQuery.parse(args);
    const tasks = queryTasks(input, { actor: 'agent', timeZone });
    if (!format) return tasks;
    return {
      rows: tasks.slice(offset, offset + limit).map((task) => fields.map((field) => taskColumn(task, field))),
      total: tasks.length, more: offset + limit < tasks.length,
    };
  };
}
