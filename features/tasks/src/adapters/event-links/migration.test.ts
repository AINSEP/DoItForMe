import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { sourceChecksum } from '@jini-ai/db/migrate';
import { eventLinksMigrationChecksum } from './migration.ts';
import { eventLinksDdl } from './testing/event-links-ddl.ts';

test('the event-link schema applies twice cleanly and its checksum stays pinned', () => {
  const db = new DatabaseSync(':memory:');
  for (let pass = 0; pass < 2; pass += 1) db.exec(eventLinksDdl);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND (name LIKE 'task_event%' OR name LIKE 'task_incoming%') ORDER BY name").all().map(({ name }) => name);
  deepStrictEqual(tables, ['task_event_links', 'task_event_sources', 'task_incoming_events']);
  equal(sourceChecksum({ text: eventLinksDdl }), eventLinksMigrationChecksum);
  db.close();
});

test('the ledgered migration step holds exactly the schema the tests use', () => {
  ok(readFileSync(new URL('./migration.ts', import.meta.url), 'utf8').includes(eventLinksDdl));
});
