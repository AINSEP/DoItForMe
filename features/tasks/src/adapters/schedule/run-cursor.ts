import type { DatabaseSync } from 'node:sqlite';

export function bindScheduleRunCursor(db: DatabaseSync) {
  const cursor = db.prepare('SELECT sequence AS cursor FROM scheduler_runs WHERE id = ?');
  return (id: string) => (cursor.get(id) as { cursor: number }).cursor;
}
