import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numberedSqlPlaceholders } from './guard-sql-placeholders.mjs';

test('SQL prepare and exec reject numbered bindings even in a conditional or named query', () => {
  const source = [
    "const bad = 'SELECT * FROM decks WHERE id = ?1';",
    "db.prepare(hasSlugs ? bad : 'SELECT id FROM decks WHERE id = ?');",
    'db.exec(`UPDATE ${table} SET slug = ?2 WHERE id = ?`);',
    "db['prepare']('SELECT ?' + '39');",
  ].join('\n');
  assert.deepEqual(numberedSqlPlaceholders('features/sample.ts', source).map(({ line }) => line), [2, 3, 4]);
});

test('allows anonymous bindings and does not confuse comments or quoted text with bindings', () => {
  const source = [
    "db.prepare('SELECT ?, \"?2\", [?3] /* ?4 */');",
    'db.exec(`SELECT \'?5\' -- ?6\n`);',
    "console.log('?7');",
  ].join('\n');
  assert.deepEqual(numberedSqlPlaceholders('apps/sample.ts', source), []);
});
