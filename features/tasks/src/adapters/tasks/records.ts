import { CommandRefusal, StaleInverseError } from '@difm/commands';
import { isDeepStrictEqual } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import { defaultBrowserAccess, inboxStatuses, todoTypeId, type BrowserAccess, type Task, type TaskActivity, type TaskDetail, type TaskQuery, type TaskStep, type TaskType, type taskCreateInput,
  type taskUpdateInput } from '@difm/contracts';
import { dependenciesOnly } from '../../core/dependency-edits.ts';
import type { TaskStatusChanged } from './dependency-activity.ts';
import type { createTaskDependencies } from './dependencies.ts';
import type { Actor } from './activity.ts';
import type { createTaskTypes } from './types.ts';
import { validateFields } from './types.ts';

type Create = z.infer<typeof taskCreateInput>;
type Update = z.infer<typeof taskUpdateInput>;
type Row = Omit<Task, 'fields' | 'waitsFor'> & { fields: string };
const taskColumns = 'id, type_id AS typeId, title, status, fields, source_url AS sourceUrl, reason, evidence, created_at AS createdAt, updated_at AS updatedAt, browser_access AS browserAccess';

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

export function createTaskRecords({ db, liveTask, dependencies }: {
  db: DatabaseSync; liveTask: string; dependencies: ReturnType<typeof createTaskDependencies>;
}) {
  const read = (row: Row) => ({ ...decode({ row }), waitsFor: dependencies.list({ id: row.id }) });
  const select = db.prepare(`SELECT ${taskColumns} FROM tasks WHERE id = ? AND ${liveTask}`);
  const insert = db.prepare(`INSERT INTO tasks (id, type_id, title, status, fields, source_url, reason, evidence, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const update = db.prepare(`UPDATE tasks SET title = :title, status = :status, fields = :fields, source_url = :sourceUrl,
    reason = :reason, evidence = :evidence, updated_at = :updatedAt, browser_access = :browserAccess WHERE id = :id`);
  const find = ({ id }: { id: string }) => {
    const row = select.get(id) as Row | undefined;
    return row && read(row);
  };
  return {
    find,
    ...bindTaskLists(db, liveTask, dependencies.waiting),
    get: ({ id }: { id: string }) => {
      const task = find({ id });
      if (!task) throw new CommandRefusal('INPUT', 'This task is unavailable. Use task.list to find a current task.');
      return task;
    },
    insert: ({ task }: { task: Task }) => {
      const { id, typeId, title, status, fields, sourceUrl, reason, evidence, createdAt, updatedAt } = task;
      insert.run(id, typeId, title, status, JSON.stringify(fields), sourceUrl, reason, evidence, createdAt, updatedAt);
    },
    update: ({ task }: { task: Task }) => {
      const { id, title, status, fields, sourceUrl, reason, evidence, updatedAt, browserAccess = defaultBrowserAccess } = task;
      update.run({ ':title': title, ':status': status, ':fields': JSON.stringify(fields), ':sourceUrl': sourceUrl, ':reason': reason,
        ':evidence': evidence, ':updatedAt': updatedAt, ':browserAccess': browserAccess, ':id': id });
    },
  };
}

function bindTaskLists(db: DatabaseSync, liveTask: string, waiting: string) {
  const where = `WHERE ${liveTask} AND type_id = coalesce(:type, type_id)
    AND (:status IS NULL OR status = :status)
    AND (:open = 0 OR status NOT IN ('done', 'skipped', 'submitted'))
    AND (:inbox = 0 OR status IN ('${inboxStatuses.join("','")}'))
    AND (:ready IS NULL OR (${waiting}) = :ready)
    AND (:visible IS NULL OR type_id IN (SELECT value FROM json_each(:visible)))
    AND id NOT IN (SELECT value FROM json_each(:excluded))`;
  const count = db.prepare(`SELECT COUNT(*) AS total FROM tasks ${where}`);
  const list = db.prepare(`SELECT ${taskColumns} FROM tasks ${where} ORDER BY updated_at DESC, rowid DESC LIMIT ? OFFSET ?`);
  return {
    readList: (input: TaskQuery, visible: ReadonlySet<string> | undefined, paged: boolean) => {
      const params = taskListParams(input, visible);
      const rows = (list.all(params, paged ? input.limit ?? -1 : -1, paged ? input.offset ?? 0 : 0) as Row[]).map((row) => decode({ row }));
      return { rows, total: paged ? Number(count.get(params)?.total) : rows.length };
    },
  };
}

function taskListParams(input: TaskQuery, visible: ReadonlySet<string> | undefined) {
  return {
    ':type': input.typeId ?? null, ':status': input.status === 'open' ? null : input.status ?? null,
    ':open': Number(input.status === 'open'), ':inbox': Number(Boolean(input.inbox)),
    ':ready': input.readiness === undefined ? null : Number(input.readiness === 'waiting'),
    ':visible': visible ? JSON.stringify([...visible]) : null, ':excluded': JSON.stringify(input.excludeIds ?? []),
  };
}

function dependencyRevision(task: Task | undefined) {
  return task && { ...task, waitsFor: task.waitsFor?.map(({ id }) => id) ?? [] };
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

function taskFieldChanges(fields: Task['fields'], due: Create['due'], priority: Create['priority']) {
  const next = { ...fields };
  for (const [key, value] of [['due-date', due], ['priority', priority]] as const) {
    if (value === undefined) continue;
    if (next[key] !== undefined && next[key] !== value) throw new CommandRefusal('INPUT', `Supply one value for ${key}.`);
    next[key] = value;
  }
  return next;
}

type WritePorts = {
  types: ReturnType<typeof createTaskTypes>; records: ReturnType<typeof createTaskRecords>;
  now: () => string; newId: () => string;
  dependencies: ReturnType<typeof createTaskDependencies>;
  afterStatus: TaskStatusChanged;
  readSteps: (input: { id: string }) => TaskStep[];
  initializeSteps: (input: { task: Task; type: TaskType }) => void;
  log: (input: { activity?: TaskActivity; id: string; actor: Actor; message: string; evidence?: string }) => TaskDetail['events'][number];
};

function newTask({ input, id, at }: { input: Create; id: string; at: string }): Task {
  const { typeId, title, fields = {}, due, priority, status = 'new', sourceUrl = null, reason = null, evidence = null } = input;
  return { id, typeId, title, fields: taskFieldChanges(fields, due, priority),
    status, sourceUrl, reason, evidence, browserAccess: defaultBrowserAccess, createdAt: at, updatedAt: at };
}

function bindTaskCreation({ types, records, now, newId, readSteps, initializeSteps, log, dependencies }: WritePorts) {
  return ({ input, actor }: { input: Create; actor: Actor }) => {
    // The user can ask for a plain To-do in chat; only To-dos taken from a document go through Action Items review.
    if (actor === 'agent' && input.typeId === todoTypeId && documentDerived({ input })) throw new Error('To attach sourceUrl, evidence or source-* fields, propose a document-derived To-do via Action Items review. For one To-do the user explicitly named, omit those provenance fields and put any requested fact in the title, due field or reason.');
    const type = types.requireEnabled({ id: input.typeId });
    const at = now();
    const task = newTask({ input, id: newId(), at });
    validate({ task, type, actor });
    ensureReadiness({ task, type, actor, readSteps });
    records.insert({ task });
    task.waitsFor = dependencies.replace({ id: task.id, dependencyIds: input.dependencyIds ?? [] });
    initializeSteps({ task, type });
    log({ id: task.id, actor, activity: { kind: 'created', to: task.status }, message: `Task created (${task.status}).`, ...(task.evidence ? { evidence: task.evidence } : {}) });
    return task;
  };
}

export function bindTaskWrites(ports: WritePorts) {
  const { types, records, now, readSteps, log, dependencies, afterStatus } = ports;
  return {
    create: bindTaskCreation(ports),
    setBrowserAccess: ({ id, browserAccess, actor }: { id: string; browserAccess: BrowserAccess; actor: Actor }) => {
      const previous = records.get({ id });
      if ((previous.browserAccess ?? defaultBrowserAccess) === browserAccess) return previous;
      const updatedAt = new Date(Math.max(Date.parse(now()), Date.parse(previous.updatedAt) + 1)).toISOString();
      const task = { ...previous, browserAccess, updatedAt };
      records.update({ task });
      log({ id, actor, message: 'Browser access changed to ' + browserAccess + '.' });
      return task;
    },
    restore: ({ previous, expected, actor, dependenciesOnly }: { previous: Task; expected: Task; actor: Actor; dependenciesOnly?: boolean }) => {
      if (!isDeepStrictEqual(dependencyRevision(records.find(expected)), dependencyRevision(expected))) throw new StaleInverseError('This task changed since the command ran.');
      const type = actor === 'agent' ? types.requireEnabled({ id: expected.typeId }) : types.get({ id: expected.typeId });
      if (!dependenciesOnly) validate({ task: previous, type, actor, previous: expected });
      // Restore the original revision so several changes to the same task can unwind in order.
      records.update({ task: previous });
      dependencies.replace({ id: previous.id, dependencyIds: previous.waitsFor?.map(({ id }) => id) ?? [], restoring: true });
      log({ id: expected.id, actor, activity: { kind: 'change-undone' }, message: 'Task change undone.' });
      afterStatus({ id: expected.id, before: expected.status, after: previous.status, actor });
    },
    update: ({ input, actor, reviewedStatus = false }: { input: Update; actor: Actor; reviewedStatus?: boolean }) => {
      const previous = records.get(input);
      const type = actor === 'agent' ? types.requireEnabled({ id: previous.typeId }) : types.get({ id: previous.typeId });
      const at = new Date(Math.max(Date.parse(now()), Date.parse(previous.updatedAt) + 1)).toISOString();
      const { dependencyIds, due, priority, fields = {}, ...changes } = input;
      const task: Task = { ...previous, ...changes,
        fields: { ...previous.fields, ...taskFieldChanges(fields, due, priority) }, updatedAt: at };
      if (!dependenciesOnly(input)) {
        validate({ task, type, actor, previous, reviewedStatus });
        ensureReadiness({ task, type, actor, readSteps });
      }
      records.update({ task });
      if (dependencyIds) task.waitsFor = dependencies.replace({ id: task.id, dependencyIds });
      const message = previous.status === task.status ? 'Task updated.' : `Status changed from ${previous.status} to ${task.status}.`;
      log({ id: task.id, actor, message,
        activity: previous.status === task.status ? { kind: 'system' } : { kind: 'status-changed', from: previous.status, to: task.status },
        ...(input.evidence ? { evidence: input.evidence } : {}) });
      afterStatus({ id: task.id, before: previous.status, after: task.status, actor });
      return task;
    },
  };
}
