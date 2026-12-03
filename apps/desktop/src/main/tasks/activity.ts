import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import { type draftInput, type Task, type TaskArtifact, type TaskEvent, type TaskStep, type TaskType, type stepInput } from '../../contracts/tasks.ts';
import type { Actor } from './records.ts';

type Id = { id: string };
type Ports = { db: DatabaseSync; newId: () => string; now: () => string };

function nextAttempt(previous: TaskStep | undefined, state: TaskStep['state'], retry?: boolean) {
  return (previous?.attempt ?? 0) + Number(Boolean(retry || (state === 'doing' && previous?.state !== 'doing')));
}

function bindSteps({ db }: Pick<Ports, 'db'>) {
  const all = db.prepare('SELECT key, state, attempt, notes FROM task_steps WHERE task_id = ? ORDER BY rowid');
  const select = db.prepare('SELECT key, state, attempt, notes FROM task_steps WHERE task_id = ? AND key = ?');
  const insert = db.prepare("INSERT OR IGNORE INTO task_steps (task_id, key, state) VALUES (?, ?, 'todo')");
  const update = db.prepare(`INSERT INTO task_steps (task_id, key, state, notes, attempt) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(task_id, key) DO UPDATE SET state = excluded.state, notes = excluded.notes, attempt = excluded.attempt`);
  return {
    list: ({ id }: Id) => all.all(id) as TaskStep[],
    initialize: ({ task, type }: { task: Task; type: TaskType }) => {
      for (const { key } of type.steps) insert.run(task.id, key);
    },
    update: ({ input, actor, type }: { input: z.infer<typeof stepInput>; actor: Actor; type: TaskType }): TaskStep => {
      const { id, key, state, retry } = input;
      const step = type.steps.find((step) => step.key === key);
      if (!step) throw new Error('This step is unavailable.');
      if (actor === 'agent' && step.humanOnly && state !== 'waiting-on-you') throw new Error('This step requires you.');
      const previous = select.get(id, key) as TaskStep | undefined;
      const attempt = nextAttempt(previous, state, retry);
      const notes = input.notes === undefined ? previous?.notes ?? null : input.notes;
      update.run(id, key, state, notes, attempt);
      return { key, state, notes, attempt };
    },
  };
}

function bindArtifacts({ db, newId, now }: Ports) {
  const read = db.prepare('SELECT id, task_id AS taskId, kind, state, content, file_ref AS fileRef, created_at AS createdAt FROM task_artifacts WHERE id = ?');
  const all = db.prepare('SELECT id, kind, state, content, file_ref AS fileRef, created_at AS createdAt FROM task_artifacts WHERE task_id = ? ORDER BY rowid');
  const insert = db.prepare("INSERT INTO task_artifacts (id, task_id, kind, state, content, file_ref, created_at) VALUES (?, ?, ?, 'draft', ?, ?, ?)");
  const approve = db.prepare("UPDATE task_artifacts SET state = 'approved' WHERE id = ? AND state = 'draft' RETURNING task_id AS taskId");
  const edit = db.prepare(`UPDATE task_artifacts SET content=?
    WHERE id=? AND content=? AND state='draft' AND file_ref IS NULL RETURNING task_id AS taskId, kind`);
  return {
    list: ({ id }: Id) => all.all(id) as TaskArtifact[],
    read: ({ id }: Id) => read.get(id) as (TaskArtifact & { taskId: string }) | undefined,
    edit: ({ id, expected, content }: Id & { expected: string; content: string }) => {
      const row = edit.get(content, id, expected) as { taskId: string; kind: string } | undefined;
      if (!row) throw new Error('This draft changed or was approved. Reopen the current draft.');
      return row;
    },
    add: ({ input, type }: { input: z.infer<typeof draftInput>; type: TaskType }): TaskArtifact => {
      const { id: taskId, kind, content, fileRef = null } = input;
      if (type.artifacts.length && !type.artifacts.includes(kind)) throw new Error('This artifact kind is unavailable.');
      const id = newId();
      const createdAt = now();
      insert.run(id, taskId, kind, content, fileRef, createdAt);
      return { id, kind, state: 'draft', content, fileRef, createdAt };
    },
    approve: ({ id }: Id) => {
      const row = approve.get(id) as { taskId: string } | undefined;
      if (!row) throw new Error('This draft is unavailable or already approved.');
      return row.taskId;
    },
  };
}

export function createTaskActivity({ db, newId, now }: Ports) {
  const all = db.prepare('SELECT id, at, actor, message, evidence FROM task_events WHERE task_id = ? ORDER BY rowid DESC');
  const insert = db.prepare('INSERT INTO task_events (id, task_id, at, actor, message, evidence) VALUES (?, ?, ?, ?, ?, ?)');
  return {
    steps: bindSteps({ db }),
    artifacts: bindArtifacts({ db, newId, now }),
    events: ({ id }: Id) => all.all(id) as TaskEvent[],
    log: ({ id: taskId, actor, message, evidence = null }: Id & { actor: Actor; message: string; evidence?: string | null }): TaskEvent => {
      const id = newId();
      const at = now();
      insert.run(id, taskId, at, actor, message, evidence);
      return { id, at, actor, message, evidence };
    },
  };
}
