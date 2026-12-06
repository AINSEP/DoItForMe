import { StaleInverseError } from '@difm/commands';
import { liveRecord } from '../trash/service.ts';
import { isDeepStrictEqual } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type { taskDue, taskSort } from '../../contracts/tasks.ts';
import { inboxStatuses, todoTypeId, type Task, type TaskDetail, type TaskStep, type TaskType, type taskCreateInput,
  type taskUpdateInput } from '../../contracts/tasks.ts';
import type { createTaskTypes } from './types.ts';
import { validateFields } from './types.ts';

export type Actor = 'user' | 'agent';
type Create = z.infer<typeof taskCreateInput>;
type Update = z.infer<typeof taskUpdateInput>;
type Row = Omit<Task, 'fields'> & { fields: string };
const taskColumns = 'id, type_id AS typeId, title, status, fields, source_url AS sourceUrl, reason, evidence, created_at AS createdAt, updated_at AS updatedAt';

function decode({ row }: { row: Row }): Task {
  return { ...row, fields: JSON.parse(row.fields) as Task['fields'] };
}

function validate({ task, type, actor, previous, reviewedStatus }: { task: Task; type: TaskType; actor: Actor; previous?: Task; reviewedStatus?: boolean }) {
  validateFields({ type, fields: task.fields });
  if (task.status === 'skipped' && !task.reason) throw new Error('Give a reason for skipping this task.');
  if (task.status === 'submitted' && !task.evidence) throw new Error('Provide confirmation evidence for submission.');
  if (actor === 'agent') validateAgentStatus({ task, type, previous, reviewedStatus });
}

function validateAgentStatus({ task, type, previous, reviewedStatus }: { task: Task; type: TaskType; previous?: Task; reviewedStatus?: boolean }) {
  const protectedStatus = (status: Task['status']) => status === 'submitted' || type.humanStatuses.includes(status);
  if (protectedStatus(task.status) && (!reviewedStatus || task.status === 'submitted')) {
    throw new Error('This status requires the owner. For a status-only change use task.confirmStatus, except submitted, which must be recorded in the app by the owner.');
  }
  if (previous && protectedStatus(previous.status)) throw new Error('Only you can change this confirmed task.');
}

type Filter = { status?: Task['status'] | 'open'; query?: string; due?: z.infer<typeof taskDue>; sort?: z.infer<typeof taskSort>; limit?: number; offset?: number };
const closedStatuses = new Set<Task['status']>(['done', 'skipped', 'submitted']);

function localDay(now: Date, timeZone: string | undefined) {
  const parts = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).formatToParts(now);
  return ['year', 'month', 'day'].map((name) => parts.find(({ type }) => type === name)!.value).join('-');
}

function addDays(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function dueRange(due: NonNullable<Filter['due']>, timeZone: string | undefined) {
  if (typeof due === 'object') return due;
  if (/^\d/u.test(due)) return { from: due, to: due };
  const today = localDay(new Date(), timeZone);
  if (due === 'today') return { from: today, to: today };
  if (due === 'tomorrow') {
    const tomorrow = addDays(today, 1);
    return { from: tomorrow, to: tomorrow };
  }
  if (due === 'overdue') return { from: '', to: addDays(today, -1) };
  if (due === 'next-7-days') return { from: today, to: addDays(today, 6) };
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monday = addDays(today, -((weekday + 6) % 7) + (due === 'next-week' ? 7 : 0));
  return { from: monday, to: addDays(monday, 6) };
}

const deadline = (row: Task) => row.fields['due-date']?.match(/^\d{4}-\d{2}-\d{2}$/u)?.[0];

export function filterTaskPage(rows: Task[], { status, query, due, sort, limit, offset = 0 }: Filter, timeZone?: string) {
  const title = query?.toLocaleLowerCase();
  const range = due && due !== 'none' ? dueRange(due, timeZone) : undefined;
  const matching = rows.filter((row) => {
    if (status === 'open' && closedStatuses.has(row.status)) return false;
    if (title && !row.title.toLocaleLowerCase().includes(title)) return false;
    const date = deadline(row);
    if (due === 'none') return !date;
    return !range || Boolean(date && date >= range.from && date <= range.to);
  });
  if (sort === 'title') matching.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'due' || sort === 'due-asc' || sort === 'due-desc') matching.sort((a, b) => {
    const first = deadline(a);
    const second = deadline(b);
    if (!first || !second) return Number(!first) - Number(!second);
    return sort === 'due-desc' ? second.localeCompare(first) : first.localeCompare(second);
  });
  return { rows: matching.slice(offset, limit === undefined ? undefined : offset + limit), total: matching.length };
}

export function filterTasks(rows: Task[], input: Filter, timeZone?: string) {
  return filterTaskPage(rows, input, timeZone).rows;
}

export function createTaskRecords({ db }: { db: DatabaseSync }) {
  const select = db.prepare(`SELECT ${taskColumns} FROM tasks WHERE id = ? AND ${liveRecord('task', 'tasks.id')}`);
  const list = db.prepare(`SELECT ${taskColumns} FROM tasks
    WHERE ${liveRecord('task', 'tasks.id')} AND type_id = coalesce(?, type_id) AND status = coalesce(?, status)
      AND (? = 0 OR status IN (?, ?)) ORDER BY updated_at DESC, rowid DESC`);
  const insert = db.prepare(`INSERT INTO tasks (id, type_id, title, status, fields, source_url, reason, evidence, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const update = db.prepare('UPDATE tasks SET title = ?, status = ?, fields = ?, source_url = ?, reason = ?, evidence = ?, updated_at = ? WHERE id = ?');
  const find = ({ id }: { id: string }) => {
    const row = select.get(id) as Row | undefined;
    return row && decode({ row });
  };
  return {
    find,
    list: ({ typeId, status, inbox }: { typeId?: string; status?: Task['status']; inbox?: boolean }) =>
      (list.all(typeId ?? null, status ?? null, Number(Boolean(inbox)), ...inboxStatuses) as Row[]).map((row) => decode({ row })),
    get: ({ id }: { id: string }) => {
      const task = find({ id });
      if (!task) throw new Error('This task is unavailable.');
      return task;
    },
    insert: ({ task }: { task: Task }) => {
      const { id, typeId, title, status, fields, sourceUrl, reason, evidence, createdAt, updatedAt } = task;
      insert.run(id, typeId, title, status, JSON.stringify(fields), sourceUrl, reason, evidence, createdAt, updatedAt);
    },
    update: ({ task }: { task: Task }) => {
      const { id, title, status, fields, sourceUrl, reason, evidence, updatedAt } = task;
      update.run(title, status, JSON.stringify(fields), sourceUrl, reason, evidence, updatedAt, id);
    },
  };
}

function ensureReadiness({ task, type, actor, readSteps }: {
  task: Task; type: TaskType; actor: Actor; readSteps: (input: { id: string }) => TaskStep[];
}) {
  if (actor !== 'agent' || task.status !== 'ready-to-submit') return;
  const done = new Set(readSteps({ id: task.id }).filter(({ state }) => state === 'done').map(({ key }) => key));
  const unmet = type.steps.find(({ key, requiredBeforeReady }) => requiredBeforeReady && !done.has(key));
  if (unmet) throw new Error(`Complete this step before marking the task ready: ${unmet.label}.`);
}

const sourceFields = ['source-reference', 'source-location', 'source-quote'] as const;

function documentDerived({ input }: { input: Create }) {
  return Boolean(input.sourceUrl || input.evidence || sourceFields.some((key) => input.fields?.[key]));
}

function createFields(fields: Task['fields'], due: Create['due'], priority: Create['priority']) {
  const next = { ...fields };
  for (const [key, value] of [['due-date', due], ['priority', priority]] as const) {
    if (value === undefined) continue;
    if (next[key] !== undefined && next[key] !== value) throw new Error(`Supply one value for ${key}.`);
    next[key] = value;
  }
  return next;
}

type WritePorts = {
  types: ReturnType<typeof createTaskTypes>; records: ReturnType<typeof createTaskRecords>;
  now: () => string; newId: () => string;
  readSteps: (input: { id: string }) => TaskStep[];
  initializeSteps: (input: { task: Task; type: TaskType }) => void;
  log: (input: { id: string; actor: Actor; message: string; evidence?: string }) => TaskDetail['events'][number];
};

export function bindTaskWrites({ types, records, now, newId, readSteps, initializeSteps, log }: WritePorts) {
  return {
    create: ({ input, actor }: { input: Create; actor: Actor }) => {
      // The user can ask for a plain To-do in chat; only To-dos taken from a document go through Action Items review.
      if (actor === 'agent' && input.typeId === todoTypeId && documentDerived({ input })) throw new Error('To attach sourceUrl, evidence or source-* fields, propose a document-derived To-do via Action Items review. For one To-do the user explicitly named, omit those provenance fields and put any requested fact in the title, due field or reason.');
      const type = types.requireEnabled({ id: input.typeId });
      const at = now();
      const { typeId, title, fields = {}, due, priority, status = 'new', sourceUrl = null, reason = null, evidence = null } = input;
      const task: Task = { id: newId(), typeId, title, fields: createFields(fields, due, priority),
        status, sourceUrl, reason, evidence, createdAt: at, updatedAt: at };
      validate({ task, type, actor });
      ensureReadiness({ task, type, actor, readSteps });
      records.insert({ task });
      initializeSteps({ task, type });
      log({ id: task.id, actor, message: `Task created (${status}).`, ...(evidence ? { evidence } : {}) });
      return task;
    },
    restore: ({ previous, expected, actor }: { previous: Task; expected: Task; actor: Actor }) => {
      if (!isDeepStrictEqual(records.find(expected), expected)) throw new StaleInverseError('This task changed since the command ran.');
      const type = actor === 'agent' ? types.requireEnabled({ id: expected.typeId }) : types.get({ id: expected.typeId });
      validate({ task: previous, type, actor, previous: expected });
      // Restore the original revision so several changes to the same task can unwind in order.
      records.update({ task: previous });
      log({ id: expected.id, actor, message: 'Task change undone.' });
    },
    update: ({ input, actor, reviewedStatus = false }: { input: Update; actor: Actor; reviewedStatus?: boolean }) => {
      const previous = records.get(input);
      const type = actor === 'agent' ? types.requireEnabled({ id: previous.typeId }) : types.get({ id: previous.typeId });
      const at = new Date(Math.max(Date.parse(now()), Date.parse(previous.updatedAt) + 1)).toISOString();
      const task: Task = { ...previous, ...input, fields: { ...previous.fields, ...input.fields }, updatedAt: at };
      validate({ task, type, actor, previous, reviewedStatus });
      ensureReadiness({ task, type, actor, readSteps });
      records.update({ task });
      const message = previous.status === task.status ? 'Task updated.' : `Status changed from ${previous.status} to ${task.status}.`;
      log({ id: task.id, actor, message, ...(input.evidence ? { evidence: input.evidence } : {}) });
      return task;
    },
  };
}
