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

export function bindPluginTaskData({ db, tasks, registry }: {
  db: DatabaseSync; tasks: TaskService; registry: PluginRegistry;
}) {
  const count = db.prepare('SELECT count(*) AS count FROM tasks WHERE type_id = ?');
  const purgeAnswers = db.prepare('DELETE FROM saved_answers WHERE scope IN (SELECT id FROM task_types WHERE plugin_id = ?)');
  const purgeTasks = db.prepare('DELETE FROM tasks WHERE type_id IN (SELECT id FROM task_types WHERE plugin_id = ?)');
  return {
    publish: ({ record, definitions }: { record: Omit<PluginRecord, 'enabled'>; definitions: ReturnType<typeof taskDefinitions> }) => {
      sqliteTransaction({ db, work: () => {
        tasks.types.register({ pluginId: record.id, definitions });
        registry.publish({ ...record, taskTypeIds: definitions.map(({ id }) => id) });
      } });
    },
    data: ({ id }: { id: string }) => tasks.types.list().filter((type) => type.pluginId === id).map(({ id: typeId, plural, installed }) => ({
      typeId, label: plural, installed, count: Number(count.get(typeId)?.['count']),
    })),
    purge: ({ id }: { id: string }) => sqliteTransaction({ db, work: () => {
      purgeAnswers.run(id);
      purgeTasks.run(id);
    } }),
  };
}
