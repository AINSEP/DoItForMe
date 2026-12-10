import { deepStrictEqual, equal } from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { goalsChecksum, goalsDdl, goalsMigrationChecksum } from './migration.ts';

test('the goals schema applies twice cleanly and its checksum stays pinned', () => {
  const db = new DatabaseSync(':memory:');
  for (let pass = 0; pass < 2; pass += 1) db.exec(goalsDdl);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'task_goal%' ORDER BY name").all().map(({ name }) => name);
  deepStrictEqual(tables, ['task_goal_attempts', 'task_goal_checks', 'task_goals']);
  equal(goalsChecksum(), goalsMigrationChecksum);
  db.close();
});
