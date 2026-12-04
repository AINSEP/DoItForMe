import { registerSnapshotTable } from '../trash/sql.ts';
import { liveRecord, type TrashService } from '../trash/service.ts';
import type { TrashActor } from '../../contracts/trash.ts';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { taskTypeDefinition } from '../../contracts/tasks.ts';
import { sqliteTransaction } from '../sqlite-client.ts';
import type { TaskService } from '../tasks/service.ts';
import type { PluginRecord, PluginRegistry } from './registry.ts';

const manifest = z.object({
  extensions: z.object({ difm: z.object({ taskTypes: z.array(taskTypeDefinition).max(20).default([]) }).optional() }).optional(),
});

export function taskDefinitions({ content }: { content: string | undefined }) {
  if (content === undefined) return [];
  const definitions = manifest.parse(JSON.parse(content)).extensions?.difm?.taskTypes ?? [];
  if (new Set(definitions.map(({ id }) => id)).size !== definitions.length) throw new Error('Task type IDs must be unique.');
  return definitions;
}

export function bindPluginTaskData({ db, tasks, registry, trash }: {
  db: DatabaseSync; tasks: TaskService; registry: PluginRegistry; trash: TrashService;
}) {
  const live = liveRecord('task', 'tasks.id');
  const count = db.prepare(`SELECT count(*) AS count FROM tasks WHERE type_id = ? AND ${live}`);
  const answerKey = 'json_array(scope, key)';
  const answers = db.prepare(`SELECT ${answerKey} AS id FROM saved_answers WHERE scope IN (SELECT id FROM task_types WHERE plugin_id = ?)`);
  registerSnapshotTable(trash, 'pluginAnswer', db, 'saved_answers', {
    key: answerKey, columns: ['scope', 'key', 'answer'],
    details: ({ scope, key }) => ({ title: String(key), slug: String(scope), kind: 'Plugin saved answer' }),
    conflict: 'This task type already has an answer for this key. Move the current answer to Trash before restoring this item.',
  });
  return {
    publish: ({ record, definitions, enabledOnInstall }: {
      record: Omit<PluginRecord, 'enabled'>; definitions: ReturnType<typeof taskDefinitions>; enabledOnInstall?: boolean;
    }) => {
      sqliteTransaction({ db, work: () => {
        tasks.types.register({ pluginId: record.id, definitions });
        registry.publish({ ...record, taskTypeIds: definitions.map(({ id }) => id) }, { enabledOnInstall });
      } });
    },
    data: ({ id }: { id: string }) => tasks.types.list().filter((type) => type.pluginId === id).map(({ id: typeId, plural, installed }) => ({
      typeId, label: plural, installed, count: Number(count.get(typeId)?.['count']),
    })),
    trash: ({ id }: { id: string }, actor: TrashActor) => {
      const records = tasks.list({}).filter(({ typeId }) => tasks.types.get({ id: typeId }).pluginId === id);
      for (const task of records) tasks.assertDeletable({ id: task.id, actor: 'user' });
      trash.move('task', records.map((task) => task.id), actor);
      trash.move('pluginAnswer', (answers.all(id) as { id: string }[]).map((answer) => answer.id), actor);
    },
  };
}
