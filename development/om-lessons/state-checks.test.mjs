import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { stateChecks } from '../../evals/lib/state-checks.mjs';

test('OM26: scoped no-write checks ignore unrelated worker writes and catch changes to the case records', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'difm-om-state-'));
  const db = new DatabaseSync(join(dataDir, 'app.db'));
  try {
    db.exec("CREATE TABLE tasks(id TEXT PRIMARY KEY, title TEXT); INSERT INTO tasks VALUES ('case-task','Original'),('worker','Waiting')");
    const checks = stateChecks(() => false);
    const snapshots = new Map();
    checks.capture({ dataDir, snapshots, check: { kind: 'tasks', name: 'strict' } });
    checks.capture({ dataDir, snapshots, check: { kind: 'tasks', name: 'scoped', ids: ['case-task'] } });
    const unchanged = (from) => checks.unchanged({ dataDir, snapshots, check: { kind: 'tasks', from } }).pass;
    db.exec("UPDATE tasks SET title='Worker advanced' WHERE id='worker'");
    assert.equal(unchanged('strict'), false);
    assert.equal(unchanged('scoped'), true);
    db.exec("UPDATE tasks SET title='Prompt changed this' WHERE id='case-task'");
    assert.equal(unchanged('scoped'), false);
    assert.throws(() => checks.capture({ dataDir, snapshots, check: { kind: 'tasks', name: 'typo', ids: ['missing'] } }), /missing/u);
  } finally { db.close(); rmSync(dataDir, { recursive: true, force: true }); }
});
