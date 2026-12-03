import { liveRecord } from '../trash/service.ts';
import { isDeepStrictEqual } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import { inboxStatuses, todoTypeId, type Task, type TaskDetail, type TaskStep, type TaskType, type taskCreateInput,
  type taskListInput, type taskUpdateInput } from '../../contracts/tasks.ts';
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

function validate({ task, type, actor, previous }: { task: Task; type: TaskType; actor: Actor; previous?: Task }) {
  validateFields({ type, fields: task.fields });
  if (task.status === 'skipped' && !task.reason) throw new Error('Give a reason for skipping this task.');
  if (task.status === 'submitted' && !task.evidence) throw new Error('Provide confirmation evidence for submission.');
  const protectedStatus = (status: Task['status']) => status === 'submitted' || type.humanStatuses.includes(status);
  if (actor === 'agent' && protectedStatus(task.status)) throw new Error('Only you can record this status.');
  if (actor === 'agent' && previous && protectedStatus(previous.status)) throw new Error('Only you can change this confirmed task.');
}

export function createTaskRecords({ db }: { db: DatabaseSync }) {
  const select = db.prepare(`SELECT ${taskColumns} FROM tasks WHERE id = ? AND ${liveRecord('task', 'tasks.id')}`);
  const list = db.prepare(`SELECT ${taskColumns} FROM tasks
    WHERE ${liveRecord('task', 'tasks.id')} AND type_id = coalesce(?, type_id) AND status = coalesce(?, status)
      AND (? = 0 OR status IN (?, ?)) ORDER BY updated_at DESC, rowid DESC`);
  const insert = db.prepare(`INSERT INTO tasks (id, type_id, title, status, fields, source_url, reason, evidence, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const update = db.prepare('UPDATE tasks SET title = ?, status = ?, fields = ?, source_url = ?, reason = ?, evidence = ?, updated_at = ? WHERE id = ?');
  return {
    list: ({ typeId, status, inbox }: z.infer<typeof taskListInput>) =>
      (list.all(typeId ?? null, status ?? null, Number(Boolean(inbox)), ...inboxStatuses) as Row[]).map((row) => decode({ row })),
    get: ({ id }: { id: string }) => {
      const row = select.get(id) as Row | undefined;
      if (!row) throw new Error('This task is unavailable.');
      return decode({ row });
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
      if (actor === 'agent' && input.typeId === todoTypeId && documentDerived({ input })) throw new Error('Queue document-derived To-dos in Action Items for user approval.');
      const type = types.requireEnabled({ id: input.typeId });
      const at = now();
      const { typeId, title, fields = {}, status = 'new', sourceUrl = null, reason = null, evidence = null } = input;
      const task: Task = { id: newId(), typeId, title, fields, status, sourceUrl, reason, evidence, createdAt: at, updatedAt: at };
      validate({ task, type, actor });
      ensureReadiness({ task, type, actor, readSteps });
      records.insert({ task });
      initializeSteps({ task, type });
      log({ id: task.id, actor, message: `Task created (${status}).`, ...(evidence ? { evidence } : {}) });
      return task;
    },
    restore: ({ previous, expected, actor }: { previous: Task; expected: Task; actor: Actor }) => {
      const current = records.get(expected);
      if (!isDeepStrictEqual(current, expected)) throw new Error('This task changed since the command ran.');
      const type = actor === 'agent' ? types.requireEnabled({ id: current.typeId }) : types.get({ id: current.typeId });
      validate({ task: previous, type, actor, previous: current });
      // Restore the original revision so several changes to the same task can unwind in order.
      records.update({ task: previous });
      log({ id: current.id, actor, message: 'Task change undone.' });
    },
    update: ({ input, actor }: { input: Update; actor: Actor }) => {
      const previous = records.get(input);
      const type = actor === 'agent' ? types.requireEnabled({ id: previous.typeId }) : types.get({ id: previous.typeId });
      const at = new Date(Math.max(Date.parse(now()), Date.parse(previous.updatedAt) + 1)).toISOString();
      const task: Task = { ...previous, ...input, fields: { ...previous.fields, ...input.fields }, updatedAt: at };
      validate({ task, type, actor, previous });
      ensureReadiness({ task, type, actor, readSteps });
      records.update({ task });
      const message = previous.status === task.status ? 'Task updated.' : `Status changed from ${previous.status} to ${task.status}.`;
      log({ id: task.id, actor, message, ...(input.evidence ? { evidence: input.evidence } : {}) });
      return task;
    },
  };
}
