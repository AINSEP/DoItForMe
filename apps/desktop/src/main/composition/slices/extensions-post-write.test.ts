import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { migratePluginAudit } from '../bridges/extensions-adapters.ts';
import { sqliteClient } from '../../sqlite-client.ts';
import { wirePostWrite } from './extensions.ts';

test('a read command does not look up the post-write plugins', async (context) => {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  await migratePluginAudit({ kernel: sqliteKernel({ source: sqliteClient({ db, file: ':memory:' }) }) });
  let observe!: (result: { id: string; input: unknown; caller: object; output: unknown }) => Promise<unknown>;
  const registry = { observeResults: (observer: typeof observe) => { observe = observer; },
    describe: (id: string) => ({ risk: id === 'skill.status' ? 'read' : 'local-reversible' }) };
  let lookups = 0;
  const packages = { listBundled: () => { lookups++; return []; } };
  wirePostWrite({ db, registry, packages, call: async () => ({}) } as unknown as Parameters<typeof wirePostWrite>[0]);
  assert.equal(await observe({ id: 'skill.status', input: {}, caller: {}, output: 'same' }), 'same');
  assert.equal(lookups, 0);
  await observe({ id: 'note.update', input: {}, caller: {}, output: 'same' });
  assert.equal(lookups, 1);
});

test('migrating the advisory table in place preserves an existing advisory', async (context) => {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  db.exec(`CREATE TABLE command_advisories (
    plugin TEXT NOT NULL, run_id TEXT NOT NULL, operation TEXT NOT NULL, findings TEXT NOT NULL, at INTEGER NOT NULL
  ) STRICT`);
  db.prepare('INSERT INTO command_advisories VALUES (?, ?, ?, ?, ?)').run('sample', 'prior', 'notes.save', '["one"]', 10);
  const kernel = sqliteKernel({ source: sqliteClient({ db, file: ':memory:' }) });
  await migratePluginAudit({ kernel });
  await migratePluginAudit({ kernel });
  const rows = db.prepare('SELECT * FROM command_advisories').all();
  assert.deepEqual(rows.map((row) => ({ ...row })), [
    { plugin: 'sample', run_id: 'prior', operation: 'notes.save', findings: '["one"]', at: 10 },
  ]);
});
