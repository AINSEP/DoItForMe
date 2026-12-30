import type { DatabaseSync } from 'node:sqlite';
import type { ViewRecords } from '@difm/views-design';
import type { Task } from '@difm/contracts';
import { bindTaskQuery, bindViewTaskQuery } from '@difm/tasks';
import { createRecords } from './admin-records.ts';

export function bindViewRecords({ db, changed, tasks }: {
  db: DatabaseSync; changed: () => void; tasks: Parameters<typeof bindTaskQuery>[0] & { forAssistant: (task: Task) => Task };
}): { records: ViewRecords; queryTasks: ReturnType<typeof bindViewTaskQuery> } {
  return { records: createRecords(db, changed), queryTasks: bindViewTaskQuery(bindTaskQuery(tasks), tasks.forAssistant) };
}
