import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { sourceChecksum } from '@jini-ai/db/migrate';
import { goalsMigrationChecksum } from './migration.ts';
import { goalsDdl } from './testing/goals-ddl.ts';

test('the goals schema applies twice cleanly and its checksum stays pinned', () => {
  const db = new DatabaseSync(':memory:');
  for (let pass = 0; pass < 2; pass += 1) db.exec(goalsDdl);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'task_goal%' ORDER BY name").all().map(({ name }) => name);
  deepStrictEqual(tables, ['task_goal_attempts', 'task_goal_checks', 'task_goals']);
  equal(sourceChecksum({ text: goalsDdl }), goalsMigrationChecksum);
  db.close();
});

test('the ledgered migration step holds exactly the schema the tests use', () => {
  ok(readFileSync(new URL('./migration.ts', import.meta.url), 'utf8').includes(goalsDdl));
});
