import { DatabaseSync } from 'node:sqlite';
import { eventLinksDdl } from '../adapters/event-links/testing/event-links-ddl.ts';
import { createTaskService } from '../adapters/tasks/service.ts';
import { desktopTaskState, todoDefinition } from '../adapters/action-items/todo.ts';
import { desktopTaskPluginId } from '../core/desktop-task.ts';
import { createSqliteTaskRunnerStore } from '../adapters/execution/sqlite.ts';

export function createSqliteRunnerStoreFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(eventLinksDdl);
  const ids: ReturnType<typeof import('node:crypto').randomUUID>[] = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
  const tasks = createTaskService({ db, pluginState: () => desktopTaskState, changed: () => {}, liveTask: '1' },
    { newId: () => ids.shift() ?? '00000000-0000-4000-8000-000000000003' });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const { id } = tasks.create({ input: { typeId: todoDefinition.id, title: 'Runner store fixture' }, actor: 'user' });
  return { store: createSqliteTaskRunnerStore({ db }), id, close: () => db.close() };
}
