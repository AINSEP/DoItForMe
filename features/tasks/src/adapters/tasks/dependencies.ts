import type { TaskDependency } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import { taskDependencyCopy } from '../../core/tasks-i18n.ts';

type Id = { id: string };

export function createTaskDependencies({ db, liveTask }: { db: DatabaseSync; liveTask: string }) {
  const select = db.prepare(`SELECT dependency_id AS id, tasks.title,
      CASE WHEN ${liveTask} THEN tasks.status END AS status
    FROM task_dependencies LEFT JOIN tasks ON tasks.id = dependency_id
    WHERE task_id = ? ORDER BY dependency_id`);
  const incoming = db.prepare('SELECT task_id AS id FROM task_dependencies WHERE dependency_id = ?');
  const live = db.prepare(`SELECT id FROM tasks WHERE id = ? AND ${liveTask}`);
  const reaches = db.prepare(`WITH RECURSIVE reachable(id) AS (
      VALUES (?) UNION SELECT dependency_id FROM task_dependencies JOIN reachable ON task_id = reachable.id
    ) SELECT id FROM reachable WHERE id = ?`);
  const remove = db.prepare('DELETE FROM task_dependencies WHERE task_id = ? AND dependency_id = ?');
  const add = db.prepare('INSERT INTO task_dependencies (task_id, dependency_id) VALUES (?, ?)');
  const list = ({ id }: Id) => (select.all(id) as TaskDependency[]).map((row) => ({ ...row }));
  function assertLink({ id, dependencyId, restoring }: Id & { dependencyId: string; restoring: boolean }) {
    if (id === dependencyId) throw new Error(taskDependencyCopy.linkToSelf(id));
    if (!restoring && !live.get(dependencyId)) throw new Error(taskDependencyCopy.missingLink(id, dependencyId));
    if (reaches.get(dependencyId, id)) throw new Error(taskDependencyCopy.cyclicLink(id, dependencyId));
  }
  function replace({ id, dependencyIds, restoring = false }: Id & { dependencyIds: readonly string[]; restoring?: boolean }) {
    const current = new Set(list({ id }).map((dependency) => dependency.id));
    const next = new Set(dependencyIds);
    for (const dependencyId of next) {
      if (current.has(dependencyId)) continue;
      assertLink({ id, dependencyId, restoring });
      add.run(id, dependencyId);
    }
    for (const dependencyId of current) {
      if (!next.has(dependencyId)) remove.run(id, dependencyId);
    }
    return list({ id });
  }
  return { list, replace, dependents: ({ id }: Id) => incoming.all(id) as Id[] };
}
