import { bindEventTaskSource } from '../event-links/source.ts';
import { bindAssistantTask } from '../../core/event-links/assistant-task.ts';
import { randomUUID } from 'node:crypto';
import { UNTRUSTED_NOTICE } from '@jini-ai/platform/web';
import type { z } from 'zod';
import type { TrackerTask } from '@difm/contracts';
import type { draftInput, eventInput, stepInput, TaskQuery, Task } from '@difm/contracts';
import { bindTaskRunSummary, initializeTaskExecution } from '../task-runner-storage.ts';
import { bindTaskWorkspace, taskDigest } from '../task-runner-workspace.ts';
import { sqliteTransaction } from '../transaction.ts';
import { bindDependencyActivity } from './dependency-activity.ts';
import { createTaskDependencies } from './dependencies.ts';
import { dependenciesOnly } from '../../core/dependency-edits.ts';
import { createTaskActivity, type Actor } from './activity.ts';
import { bindTaskWrites, createTaskRecords } from './records.ts';
import { filterTaskPage } from '../../core/query.ts';
import { createTaskReferences } from './references.ts';
import { initializeTasks } from './schema.ts';
import { createTaskTypes } from './types.ts';

type Id = { id: string };
type Ports = Parameters<typeof createTaskTypes>[0] & { changed: () => void; liveTask: string; purgedTask?: string };

function bindActivityWrites({ activity, typeFor, write, guard }: {
  activity: ReturnType<typeof createTaskActivity>;
  typeFor: (input: Id & { actor: Actor }) => ReturnType<ReturnType<typeof createTaskTypes>['get']>;
  guard: ReturnType<typeof initializeTaskExecution>['guard'];
  write: <T>(input: { work: () => T }) => T;
}) {
  return {
    step: ({ input, actor }: { input: z.infer<typeof stepInput>; actor: Actor }) => write({ work: () => {
      guard.write({ id: input.id, actor, step: true });
      const type = typeFor({ id: input.id, actor });
      const step = activity.steps.update({ input, actor, type });
      activity.log({ id: input.id, actor, activity: { kind: 'step-changed', step: step.key, state: step.state }, message: `Step ${step.key}: ${step.state}.` });
      return step;
    } }),
    draft: ({ input }: { input: z.infer<typeof draftInput> }) => write({ work: () => {
      guard.write({ id: input.id, actor: 'agent' });
      const type = typeFor({ id: input.id, actor: 'agent' });
      const draft = activity.artifacts.add({ input, type });
      activity.log({ id: input.id, actor: 'agent', activity: { kind: 'draft-saved', draftKind: draft.kind }, message: `Draft saved: ${draft.kind}.` });
      return draft;
    } }),
    approve: ({ id }: Id) => write({ work: () => {
      guard.draft({ id });
      const taskId = activity.artifacts.approve({ id });
      activity.log({ id: taskId, actor: 'user', message: 'Draft approved.' });
    } }),
    log: ({ input }: { input: z.infer<typeof eventInput> }) => write({ work: () => {
      guard.write({ id: input.id, actor: 'agent' });
      typeFor({ id: input.id, actor: 'agent' });
      return activity.log({ ...input, actor: 'agent', activity: { kind: 'note' } });
    } }),
  };
}

type TaskRecordHook = (input: { task: ReturnType<ReturnType<typeof bindTaskWrites>['create']> }) => void;

function bindReviewedWrites({ writes, write, activity, guard, records, sources }: Pick<Parameters<typeof bindActivityWrites>[0], 'write' | 'activity' | 'guard'> & {
  writes: ReturnType<typeof bindTaskWrites>; records: ReturnType<typeof createTaskRecords>; sources: ReturnType<typeof bindEventTaskSource>;
}) {
  return {
    create: ({ record, ...input }: Parameters<typeof writes.create>[0] & { record?: TaskRecordHook }) => write({ work: () => {
      const task = writes.create(input);
      record?.({ task });
      return task;
    } }),
    update: (input: Parameters<typeof writes.update>[0]) => write({ work: () => {
      guard.write({ id: input.input.id, actor: input.actor, dependenciesOnly: dependenciesOnly(input.input),
        status: input.reviewedStatus ? undefined : input.input.status });
      const before = records.get(input.input);
      const task = writes.update(input);
      if (input.actor === 'user') sources.personWrote(before, task);
      return task;
    } }),
    setBrowserAccess: (input: Parameters<typeof writes.setBrowserAccess>[0]) => write({ work: () => {
      guard.write({ id: input.id, actor: input.actor });
      return writes.setBrowserAccess(input);
    } }),
    restore: (input: Parameters<typeof writes.restore>[0]) => write({ work: () => {
      guard.write({ id: input.previous.id, actor: input.actor,
        dependenciesOnly: input.dependenciesOnly, status: input.dependenciesOnly ? undefined : input.previous.status });
      writes.restore(input);
    } }),
    createReviewed: ({ input, record }: { input: Parameters<typeof writes.create>[0]['input']; record: TaskRecordHook }) =>
      write({ work: () => { const task = writes.create({ input, actor: 'user' }); record({ task }); return task; } }),
    editDraft: (input: Parameters<typeof activity.artifacts.edit>[0]) => write({ work: () => {
      guard.draft({ id: input.id });
      const { taskId, kind } = activity.artifacts.edit(input);
      activity.log({ id: taskId, actor: 'user', message: `Draft edited: ${kind}.` });
    } }),
  };
}

function bindTaskQueries(records: ReturnType<typeof createTaskRecords>, dependencies: ReturnType<typeof createTaskDependencies>, types: ReturnType<typeof createTaskTypes>,
  assistant: ReturnType<typeof bindAssistantTask>, now: () => number) {
  const visibleLinks = (task: Task) => {
    if (!task.waitsFor?.length) return task;
    const visibleTypes = new Set(types.list().filter(({ enabled }) => enabled).map(({ id }) => id));
    return { ...task, waitsFor: dependencies.list({ id: task.id, visibleTypes }) };
  };
  const forActor = ({ task, actor }: { task: Task; actor: Actor }): Task & { externalContent?: unknown } =>
    actor === 'user' ? task : assistant(visibleLinks(task));
  type ListInput = Omit<TaskQuery, 'timeZone'>;
  const listPage = (input: ListInput, options?: { timeZone?: string; visibleTypes?: ReadonlySet<string> }) => {
    // Locale-dependent title and due-date matching still uses the workspace's existing rules.
    const inSql = !input.query && !input.due && (!input.sort || input.sort === 'updated');
    const selected = records.readList(input, options?.visibleTypes, inSql);
    const page = inSql ? selected : filterTaskPage(selected.rows, { ...input, readiness: undefined }, { now, timeZone: options?.timeZone });
    const waitsFor = dependencies.grouped(page.rows.map(({ id }) => id), options?.visibleTypes);
    return { ...page, rows: page.rows.map((task) => ({ ...task, waitsFor: waitsFor.get(task.id) ?? [] })) };
  };
  return { forActor, listPage, list: (...args: Parameters<typeof listPage>) => listPage(...args).rows };
}

function bindTaskTransaction({ db, changed }: Pick<Ports, 'db' | 'changed'>) {
  const write = <T,>({ work }: { work: () => T }): T => {
    let completed!: T;
    sqliteTransaction({ db, work: () => { completed = work(); } });
    changed();
    return completed;
  };
  const writeDraft: typeof write = ({ work }) => {
    if (!db.isTransaction) return write({ work });
    const result = work();
    changed();
    return result;
  };
  return { write, writeDraft };
}

export function createTaskService({ db, pluginState, changed, liveTask, purgedTask }: Ports, { newId = randomUUID, now = () => new Date().toISOString() } = {}) {
  initializeTasks({ db });
  const sources = bindEventTaskSource(db);
  const eventSource = sources.source;
  const assistant = bindAssistantTask(sources.record, UNTRUSTED_NOTICE);
  const types = createTaskTypes({ db, pluginState });
  const dependencies = createTaskDependencies({ db, liveTask, ...(purgedTask && { purgedTask }) });
  const records = createTaskRecords({ db, liveTask, dependencies });
  const activity = createTaskActivity({ db, newId, now });
  const afterStatus = bindDependencyActivity({ dependencies, log: activity.log });
  const workspace = bindTaskWorkspace({ db, activity, records, types, now, pluginState, afterStatus });
  const { runner, guard } = initializeTaskExecution({ db, workspace, changed, now: () => Date.parse(now()), newId });
  const references = createTaskReferences({ db, now });
  const writes = bindTaskWrites({ types, records, newId, now, dependencies, afterStatus, readSteps: activity.steps.list,
    initializeSteps: activity.steps.initialize, log: activity.log });
  const { write, writeDraft } = bindTaskTransaction({ db, changed });
  const typeFor = ({ id, actor }: Id & { actor: Actor }) => {
    const { typeId } = records.get({ id });
    return actor === 'agent' ? types.requireEnabled({ id: typeId }) : types.get({ id: typeId });
  };
  return {
    runner,
    digest: taskDigest,
    eventSource,
    forAssistant: assistant,
    /** For a list that can show only a title: the outside text is left out, not quoted. */
    assistantTitle: ({ id, title }: { id: string; title: string }): string => assistant<{ id: string; title: string }>({ id, title }).title,
    importTrackerRows: ({ rows }: { rows: readonly TrackerTask[] }) => write({ work: () => importTrackerRows({ writes, activity, rows }) }),
    types,
    references,
    ...bindTaskQueries(records, dependencies, types, assistant, () => Date.parse(now())),
    summaryForRun: bindTaskRunSummary({ db, find: records.find }),
    detail: ({ id }: Id) => ({
      task: records.get({ id }), eventSource: eventSource(id), execution: runner.view({ id }), steps: activity.steps.list({ id }),
      artifacts: activity.artifacts.list({ id }), events: activity.events({ id }),
    }),
    typeFor,
    readDraft: bindDraftReader({ activity, typeFor, records }),
    assertDeletable: ({ id, actor }: Id & { actor: Actor }) => {
      const type = typeFor({ id, actor });
      const { status } = records.get({ id });
      guard.write({ id, actor, step: true });
      if (actor === 'agent' && (status === 'submitted' || type.humanStatuses.includes(status))) {
        throw new Error('Only the user can delete this confirmed task.');
      }
    },
    createDraftFromTemplate: bindDraftTemplate({ write: writeDraft, records, types, writes, activity, sources }),
    ...bindReviewedWrites({ writes, write, activity, guard, records, sources }), ...bindActivityWrites({ activity, typeFor, write, guard }),
  };
}

function bindDraftReader({ activity, typeFor, records }: {
  activity: ReturnType<typeof createTaskActivity>; typeFor: (input: Id & { actor: Actor }) => unknown;
  records: ReturnType<typeof createTaskRecords>;
}) {
  return ({ id, actor }: Id & { actor: Actor }) => {
      const artifact = activity.artifacts.read({ id });
      if (!artifact) throw new Error('This draft is unavailable.');
      typeFor({ id: artifact.taskId, actor });
      return { ...artifact, taskTitle: records.get({ id: artifact.taskId }).title };
    };
}

function bindDraftTemplate({ write, records, types, writes, activity, sources }: {
  sources: ReturnType<typeof bindEventTaskSource>;
  write: <T>(input: { work: () => T }) => T; records: ReturnType<typeof createTaskRecords>;
  types: ReturnType<typeof createTaskTypes>; writes: ReturnType<typeof bindTaskWrites>; activity: ReturnType<typeof createTaskActivity>;
}) {
  return ({ templateId, kind, content, commit }: { templateId: string; kind: string; content: string; commit?: () => void }) => write({ work: () => {
    const { typeId, title, fields, sourceUrl } = records.get({ id: templateId });
    const type = types.requireEnabled({ id: typeId });
    const { id } = writes.create({ input: { typeId, title, fields, sourceUrl }, actor: 'agent' });
    sources.copy(templateId, id);
    activity.artifacts.add({ input: { id, kind, content }, type });
    activity.log({ id, actor: 'agent', activity: { kind: 'draft-saved', draftKind: kind }, message: `Draft saved: ${kind}.` });
    const task = writes.update({ input: { id, status: 'waiting-on-you' }, actor: 'agent' });
    commit?.();
    return task;
  } });
}

function importTrackerRows({ writes, activity, rows }: {
  writes: ReturnType<typeof bindTaskWrites>;
  activity: ReturnType<typeof createTaskActivity>; rows: readonly TrackerTask[];
}) {
  for (const { input, trackerStatus } of rows) {
    const task = writes.create({ input, actor: 'user' });
    const message = trackerStatus ? `Imported tracker status: ${trackerStatus}` : 'Imported from tracker.';
    activity.log({ id: task.id, actor: 'user', message });
  }
  return rows.length;
}

export type TaskService = ReturnType<typeof createTaskService>;
