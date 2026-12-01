import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { draftInput, eventInput, stepInput } from '../../contracts/tasks.ts';
import { sqliteTransaction } from '../sqlite-client.ts';
import { createTaskActivity } from './activity.ts';
import { bindTaskWrites, createTaskRecords, type Actor } from './records.ts';
import { createTaskReferences } from './references.ts';
import { initializeTasks } from './schema.ts';
import { createTaskTypes } from './types.ts';

type Id = { id: string };
type Ports = Parameters<typeof createTaskTypes>[0] & { changed: () => void };

function bindActivityWrites({ activity, typeFor, write }: {
  activity: ReturnType<typeof createTaskActivity>;
  typeFor: (input: Id & { actor: Actor }) => ReturnType<ReturnType<typeof createTaskTypes>['get']>;
  write: <T>(input: { work: () => T }) => T;
}) {
  return {
    step: ({ input, actor }: { input: z.infer<typeof stepInput>; actor: Actor }) => write({ work: () => {
      const type = typeFor({ id: input.id, actor });
      const step = activity.steps.update({ input, actor, type });
      activity.log({ id: input.id, actor, message: `Step ${step.key}: ${step.state}.` });
      return step;
    } }),
    draft: ({ input }: { input: z.infer<typeof draftInput> }) => write({ work: () => {
      const type = typeFor({ id: input.id, actor: 'agent' });
      const draft = activity.artifacts.add({ input, type });
      activity.log({ id: input.id, actor: 'agent', message: `Draft saved: ${draft.kind}.` });
      return draft;
    } }),
    approve: ({ id }: Id) => write({ work: () => {
      const taskId = activity.artifacts.approve({ id });
      activity.log({ id: taskId, actor: 'user', message: 'Draft approved.' });
    } }),
    log: ({ input }: { input: z.infer<typeof eventInput> }) => write({ work: () => {
      typeFor({ id: input.id, actor: 'agent' });
      return activity.log({ ...input, actor: 'agent' });
    } }),
  };
}

export function createTaskService({ db, pluginState, changed }: Ports, { newId = randomUUID, now = () => new Date().toISOString() } = {}) {
  initializeTasks({ db });
  const types = createTaskTypes({ db, pluginState });
  const records = createTaskRecords({ db });
  const activity = createTaskActivity({ db, newId, now });
  const references = createTaskReferences({ db, now });
  const writes = bindTaskWrites({ types, records, newId, now, initializeSteps: activity.steps.initialize, log: activity.log });
  const write = <T,>({ work }: { work: () => T }): T => {
    let completed!: T;
    sqliteTransaction({ db, work: () => { completed = work(); } });
    changed();
    return completed;
  };
  const typeFor = ({ id, actor }: Id & { actor: Actor }) => {
    const { typeId } = records.get({ id });
    return actor === 'agent' ? types.requireEnabled({ id: typeId }) : types.get({ id: typeId });
  };
  return {
    types,
    references,
    list: records.list,
    detail: ({ id }: Id) => ({
      task: records.get({ id }), steps: activity.steps.list({ id }),
      artifacts: activity.artifacts.list({ id }), events: activity.events({ id }),
    }),
    typeFor,
    create: (input: Parameters<typeof writes.create>[0]) => write({ work: () => writes.create(input) }),
    update: (input: Parameters<typeof writes.update>[0]) => write({ work: () => writes.update(input) }),
    import: ({ rows }: { rows: Parameters<typeof writes.create>[0]['input'][] }) =>
      write({ work: () => rows.map((input) => writes.create({ input, actor: 'user' })) }),
    ...bindActivityWrites({ activity, typeFor, write }),
  };
}

export type TaskService = ReturnType<typeof createTaskService>;
