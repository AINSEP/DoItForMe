import type { DatabaseSync } from 'node:sqlite';
import type { ViewRecords } from '@difm/views-design';
import { bindTaskQuery, bindViewTaskQuery } from '../../../features/page-check/main/index.ts';
import { createRecords } from '../../records/store.ts';

export function bindViewRecords({ db, changed, tasks }: {
  db: DatabaseSync; changed: () => void; tasks: Parameters<typeof bindTaskQuery>[0];
}): { records: ViewRecords; queryTasks: ReturnType<typeof bindViewTaskQuery> } {
  return { records: createRecords(db, changed), queryTasks: bindViewTaskQuery(bindTaskQuery(tasks)) };
}
