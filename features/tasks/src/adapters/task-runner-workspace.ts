import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AttemptState, Definition, TaskWorkspace } from '../core/index.ts';
import type { Task, TaskType } from '@difm/contracts';
import { taskInterruptionCopy } from '../core/task-runner-i18n.ts';
import type { TaskStatusChanged } from './tasks/dependency-activity.ts';
import type { createTaskActivity } from './tasks/activity.ts';
import type { createTaskRecords } from './tasks/records.ts';
import type { createTaskTypes } from './tasks/types.ts';

type Ports = {
  db: DatabaseSync;
  activity: ReturnType<typeof createTaskActivity>;
  records: ReturnType<typeof createTaskRecords>;
  types: ReturnType<typeof createTaskTypes>;
  pluginState: Parameters<typeof createTaskTypes>[0]['pluginState'];
  now: () => string;
  afterStatus: TaskStatusChanged;
};

const finalStatuses = new Set<Task['status']>(['skipped', 'ready-to-submit', 'submitted', 'follow-up', 'done']);

const statuses: Partial<Record<AttemptState, Task['status']>> = {
  running: 'in-progress', waiting: 'waiting-on-you', ready: 'ready-to-submit', skipped: 'skipped', done: 'done', rejected: 'drafting',
};

export function taskDigest({ text }: { text: string }) {
  return createHash('sha256').update(text).digest('hex');
}

function playbookSteps({ type }: { type: TaskType }): Definition[] {
  if (!type.steps.length) return [{ key: 'work', label: type.name, requiresDraft: Boolean(type.artifacts.length) }];
  const last = type.steps.at(-1);
  return type.steps.map(({ key, label, humanOnly, requiredBeforeReady, draftKinds }): Definition => ({
    key, label,
    ...(humanOnly && key === last?.key && !requiredBeforeReady ? { handoff: true } : { review: Boolean(humanOnly) }),
    draftKinds, requiresDraft: key === 'draft' && Boolean(type.artifacts.length),
  }));
}

function bindTaskSnapshots({ activity, records, types, pluginState }: Ports): TaskWorkspace['read'] {
  return ({ id }) => {
    const task = records.get({ id });
    const type = types.get({ id: task.typeId });
    const plugin = pluginState({ id: type.pluginId });
    return {
      id, waitsFor: task.waitsFor, steps: playbookSteps({ type }), drafts: activity.artifacts.list({ id }),
      runnable: plugin?.enabled === true && plugin.taskTypeIds?.includes(type.id) === true &&
        !finalStatuses.has(task.status) && !type.humanStatuses.includes(task.status),
      revision: taskDigest({ text: JSON.stringify([type, plugin?.digest, task.title, task.sourceUrl, task.fields]) }),
    };
  };
}

const restartStatuses: readonly Task['status'][] = ['drafting', 'new', 'screening', 'waiting-on-you'];

function bindTaskStatus({ db, types, now, afterStatus }: Pick<Ports, 'db' | 'types' | 'now' | 'afterStatus'>): TaskWorkspace['status'] {
  const stored = db.prepare('SELECT type_id AS typeId, status FROM tasks WHERE id = ?');
  const update = db.prepare('UPDATE tasks SET status = coalesce(?, status), reason = coalesce(?, reason), updated_at = ? WHERE id = ?');
  return ({ id, state, reason }) => {
    const task = stored.get(id) as Pick<Task, 'typeId' | 'status'> | undefined;
    if (!task) throw new Error('This task is unavailable.');
    const { humanStatuses } = types.get({ id: task.typeId });
    if (state === 'interrupted') {
      if (task.status !== 'in-progress') return;
      const restart = restartStatuses.find((candidate) => !humanStatuses.includes(candidate));
      const status = restart ?? 'waiting-on-you';
      update.run(status, restart ? reason : taskInterruptionCopy.needsReview, now(), id);
      afterStatus({ id, before: task.status, after: status, actor: 'agent' });
      return;
    }
    const status = statuses[state];
    if (status && humanStatuses.includes(status)) throw new Error('This status requires you.');
    update.run(status ?? null, reason, now(), id);
    afterStatus({ id, before: task.status, after: status, actor: 'agent' });
  };
}

export function bindTaskWorkspace(ports: Ports): TaskWorkspace {
  const { db, activity, records, types } = ports;
  const edit = db.prepare("UPDATE task_artifacts SET content = ? WHERE task_id = ? AND id = ? AND state = 'draft'");
  const approve = db.prepare("UPDATE task_artifacts SET state = 'approved' WHERE task_id = ? AND id = ? AND state = 'draft'");
  return {
    read: bindTaskSnapshots(ports),
    save: ({ id, kind, content }) => {
      if (kind.toLowerCase() === 'pdf') throw new Error('Choose a text draft kind for this run.');
      const type = types.requireEnabled({ id: records.get({ id }).typeId });
      return activity.artifacts.add({ input: { id, kind, content }, type });
    },
    edit: ({ id, edits }) => { for (const draft of edits) edit.run(draft.content, id, draft.id); },
    approve: ({ id, draftIds }) => { for (const draftId of draftIds) approve.run(id, draftId); },
    status: bindTaskStatus(ports),
    evidence: (input) => { activity.log(input); },
  };
}
