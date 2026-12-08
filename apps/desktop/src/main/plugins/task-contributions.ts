import { registerSnapshotTable } from '../composition/bridges/admin-storage.ts';
import { liveRecord, type TrashService } from '../trash/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import { bindPluginTaskContributions } from '../composition/bridges/extensions-adapters.ts';
export { taskDefinitions } from '../composition/bridges/extensions-adapters.ts';
import { sqliteTransaction } from '../sqlite-client.ts';
import type { TaskService } from '../tasks/service.ts';
import type { PluginRegistry } from './registry.ts';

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
  return bindPluginTaskContributions({
    publish: (update) => sqliteTransaction({ db, work: update }),
    registerTypes: tasks.types.register, publishPlugin: registry.publish,
    types: tasks.types.list, count: (id) => Number(count.get(id)?.['count']),
    tasks: () => tasks.list({}).map(({ id, typeId }) => ({ id, pluginId: tasks.types.get({ id: typeId }).pluginId })),
    assertDeletable: (id) => tasks.assertDeletable({ id, actor: 'user' }),
    move: trash.move, answers: (id) => (answers.all(id) as { id: string }[]).map((answer) => answer.id),
  });
}
