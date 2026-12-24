import type { DatabaseSync } from 'node:sqlite';
import { todoTypeId, type TrashTableRegistrar } from '@difm/contracts';

export function registerTasksTrash({ db, register, liveActionItems, importDismissed, actionsChanged, tasksChanged }: {
  db: DatabaseSync; register: TrashTableRegistrar; liveActionItems: string; importDismissed: (ids: string[]) => void;
  actionsChanged: () => void; tasksChanged: () => void;
}) {
  const undismiss = db.prepare("UPDATE action_items SET state = 'pending' WHERE id = ? AND state = 'dismissed'");
  register('actionItem', 'action_items', {
    title: 'title', kind: "'Action item'", changed: actionsChanged, restore: (id) => { undismiss.run(id); },
  });
  const archived = db.prepare(`SELECT id FROM action_items WHERE state = 'dismissed' AND ${liveActionItems}`);
  importDismissed((archived.all() as { id: string }[]).map(({ id }) => id));

  register('task', 'tasks', {
    title: 'title',
    kind: `CASE WHEN type_id = '${todoTypeId}' THEN 'To-do' ELSE 'Task' END`,
    changed: tasksChanged,
  });
}
