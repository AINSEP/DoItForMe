import { duplicateTaskDependencies, maxTaskDependencies, tooManyTaskDependencies, type TaskDependency } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import { taskDependencyCopy } from '../../core/tasks-i18n.ts';

type Id = { id: string };
type DependencyRow = TaskDependency & { taskId: string; typeId: string | null; unavailable: TaskDependency['unavailable'] | null };

function visibleDependency({ taskId: _taskId, typeId, unavailable, ...link }: DependencyRow, visibleTypes?: ReadonlySet<string>): TaskDependency {
  const lost = unavailable ?? (visibleTypes && typeId && !visibleTypes.has(typeId) ? 'unavailable' : undefined);
  return lost ? { id: link.id, title: null, status: null, unavailable: lost } : link;
}

function invalidDependency(id: string, dependencyId: string, reason: unknown): never {
  if (reason === 'self') throw new Error(taskDependencyCopy.linkToSelf(id));
  if (reason === 'missing') throw new Error(taskDependencyCopy.missingLink(id, dependencyId));
  throw new Error(taskDependencyCopy.cyclicLink(id, dependencyId));
}

function bindDependencyWrites(db: DatabaseSync, liveTask: string) {
  const invalid = db.prepare(`WITH RECURSIVE added(id) AS (
      SELECT value FROM json_each(?) WHERE value NOT IN (SELECT dependency_id FROM task_dependencies WHERE task_id = :task)
    ), reachable(root, id) AS (
      SELECT id, id FROM added UNION
      SELECT reachable.root, task_dependencies.dependency_id FROM reachable JOIN task_dependencies ON task_id = reachable.id
    ), checked AS (
      SELECT added.id, CASE WHEN added.id = :task THEN 'self'
        WHEN :restore = 0 AND NOT EXISTS (SELECT 1 FROM tasks WHERE tasks.id = added.id AND ${liveTask}) THEN 'missing'
        WHEN EXISTS (SELECT 1 FROM reachable WHERE root = added.id AND id = :task) THEN 'cycle' END AS reason
      FROM added
    ) SELECT id, reason FROM checked WHERE reason IS NOT NULL LIMIT 1`);
  const remove = db.prepare('DELETE FROM task_dependencies WHERE task_id = ? AND dependency_id NOT IN (SELECT value FROM json_each(?))');
  const add = db.prepare(`INSERT INTO task_dependencies (task_id, dependency_id)
    SELECT ?, value FROM json_each(?) WHERE 1 ON CONFLICT(task_id, dependency_id) DO NOTHING`);
  return ({ id, dependencyIds, restoring = false }: Id & { dependencyIds: readonly string[]; restoring?: boolean }) => {
    if (!restoring && dependencyIds.length > maxTaskDependencies) throw new Error(tooManyTaskDependencies);
    if (new Set(dependencyIds).size !== dependencyIds.length) throw new Error(duplicateTaskDependencies);
    const encoded = JSON.stringify(dependencyIds);
    const issue = invalid.get({ ':task': id, ':restore': Number(restoring) }, encoded);
    if (issue) invalidDependency(id, String(issue.id), issue.reason);
    remove.run(id, encoded);
    add.run(id, encoded);
  };
}

export function createTaskDependencies({ db, liveTask, purgedTask = '0' }: { db: DatabaseSync; liveTask: string; purgedTask?: string }) {
  const select = db.prepare(`SELECT task_id AS taskId, dependency_id AS id, tasks.title, tasks.type_id AS typeId, tasks.status,
      CASE WHEN tasks.id IS NULL THEN CASE WHEN ${purgedTask} THEN 'purged' ELSE 'removed' END
        WHEN NOT (${liveTask}) THEN 'trash' END AS unavailable
    FROM task_dependencies LEFT JOIN tasks ON tasks.id = dependency_id
    WHERE task_id IN (SELECT value FROM json_each(?)) ORDER BY task_id, dependency_id`);
  const incoming = db.prepare('SELECT task_id AS id FROM task_dependencies WHERE dependency_id = ?');
  const write = bindDependencyWrites(db, liveTask);
  const grouped = (ids: readonly string[], visibleTypes?: ReadonlySet<string>) => {
    const links = new Map<string, TaskDependency[]>();
    if (!ids.length) return links;
    for (const row of select.all(JSON.stringify(ids)) as DependencyRow[]) {
      const group = links.get(row.taskId) ?? [];
      group.push(visibleDependency(row, visibleTypes));
      links.set(row.taskId, group);
    }
    return links;
  };
  const list = ({ id, visibleTypes }: Id & { visibleTypes?: ReadonlySet<string> }) => grouped([id], visibleTypes).get(id) ?? [];
  return {
    list, grouped,
    // A missing or trashed prerequisite remains a blocker, even after permanent deletion.
    waiting: `EXISTS (SELECT 1 FROM task_dependencies WHERE task_id = tasks.id AND NOT EXISTS (
      SELECT 1 FROM tasks WHERE tasks.id = dependency_id AND status = 'done' AND ${liveTask}
    ))`,
    replace: (input: Parameters<typeof write>[0]) => { write(input); return list(input); },
    dependents: ({ id }: Id) => incoming.all(id) as Id[],
  };
}
